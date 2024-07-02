import { Readable } from 'node:stream';

import PQueue from 'npm:p-queue@^8';
import axios from 'npm:axios@^1.7.2';

import { getConfig } from './getConfig.js';

const CACHE_PATH = './cache.json';

export const updatePackages = async () => {
    console.log('· Updating packages');
    const
        t1 = Date.now(),
        {
            concurrency,
            apps
        } = await getConfig();
    let cache;
    try {
        cache = JSON.parse(await Deno.readTextFile(CACHE_PATH));
    }
    catch {
        cache = {}
    }
    const queue = new PQueue({ ...concurrency ? { concurrency } : {} });
    await Promise.all(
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
                    if(!response) return;
                    const files = [];
                    if(source.url)
                        files.push({ getStream: () => response.data });
                    else if(source.github)
                        files.push(
                            ...response
                                .data['assets']
                                .filter(item => item['name'].endsWith('.deb') && (!source.filter || item['name'].includes(source.filter)))
                                .map(item => ({
                                    getStream: async () => (await axios({
                                        url: item['browser_download_url'],
                                        responseType: 'stream'
                                    })).data
                                }))
                        );
                    await queue.addAll(files.map((file, fileIndex) => async () => {
                        const appText = `'${app.name}' (${app.sources.length > 1 ? `source #${sourceIndex + 1}, ` : ''}file #${fileIndex + 1})`;
                        console.log(`├── Downloading ${appText}`);
                        Readable.toWeb(await file.getStream()).pipeTo((await Deno.open(`./data/${source.id}-${fileIndex}.deb`, { create: true, write: true })).writable);
                        console.log(`├── Downloaded ${appText}`);
                    }));
                }
            )
        )
    );
    await Deno.writeTextFile(CACHE_PATH, JSON.stringify(cache, null, 4));
    const t2 = Date.now();
    console.log(`├── All downloads completed in ${t2 - t1}ms\n├── Generating metadata`);
    const metadata = new TextDecoder().decode(
        (await new Deno.Command(
            'dpkg-scanpackages',
            {
                args: [
                    '--multiversion',
                    'data'
                ]
            }
        ).output()).stdout
    );
    const t3 = Date.now();
    console.log(`│   └── Completed in ${t3 - t2}ms\n└── All tasks completed in ${t3 - t1}ms`);
    return metadata;
};