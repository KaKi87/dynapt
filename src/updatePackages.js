import { Readable } from 'node:stream';

import { exists } from 'https://deno.land/std@0.224.0/fs/mod.ts';
import PQueue from 'npm:p-queue@^8';
import axios from 'npm:axios@^1.7.2';
import picomatch from 'npm:picomatch@^4.0.2';
import {
    join as joinPath
} from 'https://deno.land/std@0.224.0/path/mod.ts';

import dirname from '../dirname.js';
import appimageToDeb from '../lib/appimageToDeb.js';

import { getConfig } from './getConfig.js';

const
    dataPath = joinPath(dirname, './data'),
    cachePath = joinPath(dirname, './cache.json');

export const updatePackages = async () => {
    console.log('· Updating packages');
    if(!await exists(dataPath))
        await Deno.mkdir(dataPath);
    const
        t1 = Date.now(),
        {
            concurrency,
            apps
        } = await getConfig();
    let cache;
    try {
        cache = JSON.parse(await Deno.readTextFile(cachePath));
    }
    catch {
        cache = {}
    }
    const queue = new PQueue({ ...concurrency ? { concurrency } : {} });
    const packages = await Promise.all(
        apps.flatMap(
            app => app.sources.map(
                async (source, sourceIndex) => {
                    const
                        appText = `'${app.name}'${app.sources.length > 1 ? ` (source #${sourceIndex + 1})` : ''}`,
                        response = await queue.add(async () => {
                            console.log(`├── Fetching ${appText}`);
                            const
                                url =
                                    source.url    ? source.url :
                                    source.github ? `https://api.github.com/repos/${source.github}/releases/latest` :
                                    undefined,
                                etag = cache[source.id]?.etag;
                            let response;
                            try {
                                response = await axios({
                                    url,
                                    headers: {
                                        ...etag ? {
                                            'if-none-match': etag
                                        } : {}
                                    },
                                    ...source.url ? {
                                        responseType: 'stream'
                                    } : {},
                                    validateStatus: status => [200, 304].includes(status)
                                });
                            }
                            catch(error){
                                return console.error(`├── Failed ${appText} : ${error.satck || error}`);
                            }
                            const isUnmodified =
                                source.url    ? response.status === 304 :
                                source.github ? response.status === 304 || cache[source.id]?.id === response.data['id'] :
                                undefined;
                            if(isUnmodified)
                                return console.log(`├── Canceled ${appText} : unmodified`);
                            if(!cache[source.id])
                                cache[source.id] = {};
                            cache[source.id].etag = response.headers['etag'];
                            if(source.github)
                                cache[source.id].id = response.data['id'];
                            console.log(`├── Fetched ${appText}`);
                            return response;
                        });
                    if(!response){
                        const packages = [];
                        for await (const item of Deno.readDir(dataPath)){
                            if(item.isFile && item.name.startsWith(`${source.id}-`) && item.name.endsWith('.package'))
                                packages.push(await Deno.readTextFile(joinPath(dataPath, item.name)));
                        }
                        return packages.join('');
                    }
                    const
                        files = [],
                        fileExtension = source.isAppimage ? '.appimage' : '.deb';
                    if(source.url)
                        files.push({ getStream: () => response.data });
                    else if(source.github)
                        files.push(
                            ...response
                                .data['assets']
                                .filter(item => item['name'].toLowerCase().endsWith(fileExtension) && (!source.filter || picomatch(source.filter, { nocase: true })(item['name'])))
                                .map(item => ({
                                    getStream: async () => (await axios({
                                        url: item['browser_download_url'],
                                        responseType: 'stream'
                                    })).data,
                                    creationTimestamp: new Date(item['created_at']).getTime() / 1000,
                                    tagName: response.data['tag_name']
                                }))
                        );
                    return await queue.addAll(files.map((file, fileIndex) => async () => {
                        const appText = `'${app.name}' (${app.sources.length > 1 ? `source #${sourceIndex + 1}, ` : ''}file #${fileIndex + 1})`;
                        let filePath = joinPath(dataPath, `${source.id}-${fileIndex}${fileExtension}`);
                        console.log(`├── Downloading ${appText}`);
                        try {
                            await Readable.toWeb(await file.getStream()).pipeTo((await Deno.open(filePath, { create: true, write: true })).writable);
                        }
                        catch(error){
                            return console.error(`├── Failed ${appText} : ${error.satck || error}`);
                        }
                        console.log(`├── Downloaded ${appText}\n│   Generating ${source.isAppimage ? 'DEB' : 'package'}`);
                        if(source.isAppimage){
                            await new Deno.Command('chmod', { args: ['+x', filePath] }).output();
                            filePath = await appimageToDeb(
                                filePath,
                                joinPath(dataPath, `${source.id}-${fileIndex}`),
                                {
                                    fallbackVersion: file.tagName.match(/^v?([0-9].+)/)?.[1] || file.creationTimestamp / 1000
                                }
                            );
                            console.log(`├── DEB generated for ${appText}\n│   Generating package`);
                        }
                        const packageData = new TextDecoder().decode(
                            (await new Deno.Command(
                                'dpkg-scanpackages',
                                { args: [filePath] }
                            ).output()).stdout
                        );
                        await Deno.writeTextFile(joinPath(dataPath, `${source.id}-${fileIndex}.package`), packageData);
                        console.log(`├── Package generated for ${appText}`);
                        return packageData;
                    }));
                }
            )
        )
    );
    await Deno.writeTextFile(cachePath, JSON.stringify(cache, null, 4));
    const t2 = Date.now();
    console.log(`└── Completed in ${t2 - t1}ms`);
    return packages.join('').replaceAll(/^(Filename: ).+(data\/.+)/gm, '$1$2');
};