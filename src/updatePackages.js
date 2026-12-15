import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import {
    join as joinPath
} from 'node:path';
import {
    exists,
    mkdir
} from 'node:fs/promises';

import PQueue from 'p-queue';
import axios from 'axios';
import jq from 'jq-wasm';
import dayjs from 'dayjs';
import picomatch from 'picomatch';

import dirname from '../dirname.js';
import Loxer from '../lib/loxer.js';
import createDebFromAppimage from '../lib/createDebFromAppimage.js';

import {
    getConfig,
    filterApps
} from './getConfig.js';

axios.interceptors.response.use(undefined, async error => {
    const { config } = error;
    if(error.response || (config.retries = (config.retries ?? 0) + 1) > 3) throw error;
    await Bun.sleep(250 * config.retries);
    return axios(config);
});

const
    dataPath = joinPath(dirname, './data'),
    cachePath = joinPath(dirname, './cache.json');

export const updatePackages = async () => {
    const packagesUpdateLogger = Loxer.open('Updating packages');
    if(!await exists(dataPath).catch(() => false))
        await mkdir(dataPath);
    const
        config = await getConfig(),
        {
            concurrency,
            githubAccessToken
        } = config,
        queue = new PQueue({ ...concurrency ? { concurrency } : {} });
    let cache;
    try {
        cache = await Bun.file(cachePath).text();
    }
    catch {}
    cache = cache ? JSON.parse(cache) : {};
    const packagesData = (await Promise.all(filterApps(config).map(async app => {
        const response = await queue.add(async () => {
            const
                packageFetchLogger = Loxer.open(`Fetching '${app.name}'`),
                etag = cache[app.id]?.etag;
            let url = app.url    ? app.url
                    : app.github ? `https://api.github.com/repos/${app.github.repo}/releases${app.github.prerelease ? '?per_page=1' : '/latest'}`
                                 : undefined;
            let response;
            try {
                if(app.jq){
                    packageFetchLogger.add(`Applying jq filter on '${app.name}'`);
                    url = await Promise
                        .resolve(axios(url))
                        .then(({ data }) => jq.json(data, app.jq));
                    packageFetchLogger.add(`Applied jq filter on '${app.name}'`);
                }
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
            for await (const file of (new Bun.Glob(`${app.id}-*.package`)).scan({ cwd: dataPath }))
                await Promise
                    .resolve(joinPath(dataPath, file))
                    .then(_ => Bun.file(_).text())
                    .then(_ => packages.push(_));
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
        return (await queue.addAll(files.map((file, fileIndex) => async () => {
            const
                packageDownloadLogger = Loxer.open(`Downloading '${app.name}'`),
                fileBaseName = `${app.id}-${fileIndex}`,
                outputPath = joinPath(dataPath, fileBaseName),
                appText = `'${app.name}' (file #${fileIndex + 1})`;
            await mkdir(outputPath, { recursive: true });
            let filePath = joinPath(outputPath, `${fileBaseName}${fileExtension}`);
            try {
                const fileStream = await file.getStream();
                await pipeline(fileStream, createWriteStream(filePath));
            }
            catch(error){
                packageDownloadLogger.error(error);
                return packageDownloadLogger.close(`Failed to download '${app.name}'`);
            }
            packageDownloadLogger.add(`Downloaded '${app.name}'`);
            packageDownloadLogger.add(`Generating ${app.appimage ? 'DEB' : 'package'}`);
            if(app.appimage){
                await Bun.spawn(['chmod', '+x', filePath]).exited;
                try {
                    await createDebFromAppimage({
                        inputPath: filePath,
                        outputPath,
                        fallbackVersion: file.tagName?.match(/^v?([0-9].+)/)?.[1] || file.creationTimestamp / 1000,
                        bin: app.appimage.bin
                    });
                }
                catch(error){
                    packageDownloadLogger.error(error);
                    return packageDownloadLogger.close(`Failed to generate DEB for ${appText}`);
                }
                packageDownloadLogger.add(`DEB generated for ${appText}`);
                packageDownloadLogger.add(`Generating package`);
            }
            const packageData = await Promise
                .resolve(
                    Bun.spawn(
                        [
                            'dpkg-scanpackages',
                            `./data/${fileBaseName}`
                        ],
                        {
                            cwd: dirname,
                            stderr: 'ignore'
                        }
                    )
                )
                .then(_ => new Response(_.stdout).text())
                .then(_ => _.replace(/^(Filename: ).+(data\/.+)/m, '$1$2'));
            await Promise
                .resolve(joinPath(dataPath, `${fileBaseName}.package`))
                .then(_ => Bun.write(_, packageData));
            packageDownloadLogger.close(`Package generated for ${appText}`);
            if (!cache[app.id])
                cache[app.id] = {};
            cache[app.id].etag = response.headers['etag'];
            if (app.github)
                cache[app.id].id = response.data['id'];
            return packageData;
        }))).join('');
    }))).join('');
    await Promise
        .resolve(joinPath(dataPath, 'Packages'))
        .then(_ => Bun.write(_, packagesData));
    const releaseData = await Promise
        .resolve(
            Bun.spawn(
                ['apt-ftparchive', 'release', '.'],
                {
                    cwd: dataPath
                }
            )
        )
        .then(_ => new Response(_.stdout).text());
    await Promise
        .resolve(JSON.stringify(cache, null, 4))
        .then(_ => Bun.write(cachePath, _));
    packagesUpdateLogger.close('Updated packages');
    return {
        packagesData,
        releaseData
    };
};
