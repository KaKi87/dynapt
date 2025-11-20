import { Readable } from 'node:stream';

import {
    join as joinPath
} from 'https://deno.land/std@0.224.0/path/mod.ts';
import { exists } from 'https://deno.land/std@0.224.0/fs/mod.ts';
import PQueue from 'npm:p-queue@^8';
import axios from 'npm:axios@^1.7.2';
import jq from 'https://esm.sh/jq-wasm';
import dayjs from 'npm:dayjs@^1.11';
import picomatch from 'npm:picomatch@^4.0.2';

import dirname from '../dirname.js';
import Loxer from '../lib/loxer.js';
import createDebFromAppimage from '../lib/createDebFromAppimage.js';

import { getConfig } from './getConfig.js';

const
    dataPath = joinPath(dirname, './data'),
    cachePath = joinPath(dirname, './cache.json');

export const updatePackages = async () => {
    const packagesUpdateLogger = Loxer.open('Updating packages');
    if(!await exists(dataPath))
        await Deno.mkdir(dataPath);
    const
        {
            concurrency,
            apps,
            githubAccessToken
        } = await getConfig(),
        queue = new PQueue({ ...concurrency ? { concurrency } : {} });
    let cache;
    try {
        cache = await Deno.readTextFile(cachePath);
    }
    catch {}
    cache = cache ? JSON.parse(cache) : {};
    const packagesData = (await Promise.all(apps.map(async app => {
        const response = await queue.add(async () => {
            const
                packageFetchLogger = Loxer.open(`Fetching '${app.name}'`),
                etag = cache[app.id]?.etag;
            let url = app.url    ? app.url
                    : app.github ? `https://api.github.com/repos/${app.github.repo}/releases${app.github.prerelease ? '?per_page=1' : '/latest'}`
                                 : undefined;
            if(app.jq){
                packageFetchLogger.add(`Applying jq filter on '${app.name}'`);
                url = await Promise
                    .resolve(axios(url))
                    .then(({ data }) => jq.json(data, app.jq));
                packageFetchLogger.add(`Applied jq filter on '${app.name}'`);
            }
            let response;
            try {
                response = await axios({
                    url,
                    headers: {
                        ...etag ? {
                            'if-none-match': etag
                        } : {},
                        ...app.github && githubAccessToken ? {
                            'Authorization': `token ${githubAccessToken}`
                        } : {}
                    },
                    ...app.url ? {
                        responseType: 'stream'
                    } : {},
                    validateStatus: status => [200, 304].includes(status)
                });
            }
            catch(error){
                packageFetchLogger.error(error);
                return packageFetchLogger.close(`Failed to fetch '${app.name}'`);
            }
            if(Array.isArray(response.data))
                response.data = response.data[0];
            const isUnmodified = app.url    ? response.status === 304
                               : app.github ? response.status === 304 || cache[app.id]?.id === response.data['id']
                                            : undefined;
            if(isUnmodified)
                return packageFetchLogger.close(`Canceled fetching '${app.name}' : unmodified`);
            packageFetchLogger.close(`Fetched '${app.name}'`);
            return response;
        });
        if(!response){
            const packages = [];
            for await (const item of Deno.readDir(dataPath)){
                if(item.isFile && item.name.startsWith(`${app.id}-`) && item.name.endsWith('.package'))
                    await Promise
                        .resolve(joinPath(dataPath, item.name))
                        .then(Deno.readTextFile)
                        .then(_ => packages.push(_));
            }
            return packages.join('');
        }
        const
            files = [],
            fileExtension = app.appimage ? '.appimage' : '.deb';
        if(app.url)
            files.push({
                getStream: () => response.data,
                creationTimestamp: dayjs(response.headers['last-modified']).unix()
            });
        else if(app.github)
            files.push(
                ...response
                    .data['assets']
                    .filter(item =>
                        item['name'].toLowerCase().endsWith(fileExtension)
                        &&
                        (!app.github.filter || picomatch(app.github.filter, { nocase: true })(item['name']))
                    )
                    .map(item => ({
                        getStream: async () => (await axios({
                            url: item['browser_download_url'],
                            responseType: 'stream'
                        })).data,
                        creationTimestamp: dayjs(item['created_at']).unix(),
                        tagName: response.data['tag_name']
                    }))
            );
        return await queue.addAll(files.map((file, fileIndex) => async () => {
            const
                packageDownloadLogger = Loxer.open(`Downloading '${app.name}'`),
                fileBaseName = `${app.id}-${fileIndex}`,
                outputPath = joinPath(dataPath, fileBaseName),
                appText = `'${app.name}' (file #${fileIndex + 1})`;
            await Deno.mkdir(outputPath, { recursive: true });
            let filePath = joinPath(outputPath, `${fileBaseName}${fileExtension}`);
            try {
                const fileStream = await Promise
                    .resolve(file.getStream())
                    .then(Readable.toWeb);
                await Deno
                    .open(filePath, { create: true, write: true })
                    .then(_ => _.writable)
                    .then(_ => fileStream.pipeTo(_));
            }
            catch(error){
                packageDownloadLogger.error(error);
                return packageDownloadLogger.close(`Failed to download '${app.name}'`);
            }
            packageDownloadLogger.add(`Downloaded '${app.name}'`);
            packageDownloadLogger.add(`Generating ${app.appimage ? 'DEB' : 'package'}`);
            if(app.appimage){
                await new Deno.Command('chmod', { args: ['+x', filePath] }).output();
                try {
                    filePath = await createDebFromAppimage({
                        inputPath: filePath,
                        outputPath,
                        fallbackVersion: file.tagName?.match(/^v?([0-9].+)/)?.[1] || file.creationTimestamp / 1000,
                        bin: app.appimage.bin
                    });
                }
                catch (error) {
                    packageDownloadLogger.error(error);
                    return packageDownloadLogger.close(`Failed to generate DEB for ${appText}`);
                }
                packageDownloadLogger.add(`DEB generated for ${appText}`);
                packageDownloadLogger.add(`Generating package`);
            }
            const packageData = await Promise
                .resolve(
                    new Deno.Command(
                        'dpkg-scanpackages',
                        {
                            args: [`./data/${fileBaseName}`],
                            cwd: dirname
                        }
                    )
                )
                .then(_ => _.output())
                .then(_ => _.stdout)
                .then(_ => new TextDecoder().decode(_))
                .then(_ => _.replace(/^(Filename: ).+(data\/.+)/m, '$1$2'));
            await Promise
                .resolve(joinPath(dataPath, `${fileBaseName}.package`))
                .then(_ => Deno.writeTextFile(_, packageData));
            packageDownloadLogger.close(`Package generated for ${appText}`);
            if (!cache[app.id])
                cache[app.id] = {};
            cache[app.id].etag = response.headers['etag'];
            if (app.github)
                cache[app.id].id = response.data['id'];
            return packageData;
        }));
    }))).join('');
    await Promise
        .resolve(joinPath(dataPath, 'Packages'))
        .then(_ => Deno.writeTextFile(_, packagesData));
    const releaseData = await Promise
        .resolve(
            new Deno.Command(
                'apt-ftparchive',
                {
                    args: ['release', '.'],
                    cwd: dataPath
                }
            )
        )
        .then(_ => _.output())
        .then(_ => _.stdout)
        .then(_ => new TextDecoder().decode(_));
    await Promise
        .resolve(JSON.stringify(cache, null, 4))
        .then(_ => Deno.writeTextFile(cachePath, _));
    packagesUpdateLogger.close('Updated packages');
    return {
        packagesData,
        releaseData
    };
};