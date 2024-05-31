import { Readable } from 'node:stream';

import Joi from 'npm:joi@^17';
import createFastify from 'npm:fastify@^4';
import PQueue from 'npm:p-queue@^8';
import axios from 'npm:axios@0.21.1';

{
    const
        prependMetadata = (message, isError) => {
            const metadata = `${isError ? '[!]' : '   '} [${new Date().toLocaleString()}] `;
            return `${metadata}${(message.stack || message).toString().split('\n').join(`\n${' '.repeat(metadata.length)}`)}`;
        },
        consoleLog = console.log,
        consoleError = console.error,
        writeLogFile = message => Deno.writeTextFile(
            './dynapt.log',
            `${message}\n`,
            {
                create: true,
                append: true
            }
        );
    console.log = message => {
        message = prependMetadata(message);
        consoleLog(message);
        writeLogFile(message);
    };
    console.error = message => {
        if(message === 'Not implemented: Server.setTimeout()') return;
        message = prependMetadata(message, true);
        consoleError(message);
        writeLogFile(message);
    };
}

const
    configPath = './config.json',
    cachePath = './cache.json',
    getConfig = async () => Joi.object({
        port: Joi.number().integer().positive().required(),
        concurrency: Joi.number().integer().positive().allow(null),
        apps: Joi.array().items(
            Joi.object({
                name: Joi.string().required(),
                sources: Joi.array().items(
                    Joi.object({
                        id: Joi.string().uuid(),
                        url: Joi.string().uri({ scheme: 'https' }),
                        github: Joi.string().regex(/^[\w.-]+\/[\w.-]+$/),
                        filter: Joi.string()
                    }).xor('url', 'github').with('filter', 'github')
                ).min(1).required()
            })
        )
    }).validateAsync(JSON.parse(await Deno.readTextFile(configPath))),
    {
        port
    } = await getConfig(),
    fastify = createFastify();

fastify.setErrorHandler((error, _, reply) => {
    console.error(error);
    reply.status(500).send();
});

const updatePackages = async () => {
    const t1 = Date.now();
    console.log('· Updating packages');
    const
        config = await getConfig(),
        {
            concurrency,
            apps
        } = config,
        sourcesWithoutId = apps.flatMap(app => app.sources).filter(source => !source.id);
    if(sourcesWithoutId.length){
        sourcesWithoutId.forEach(source => source.id = crypto.randomUUID());
        await Deno.writeTextFile(configPath, JSON.stringify(config, null, 4));
    }
    let cache;
    try {
        cache = JSON.parse(await Deno.readTextFile(cachePath));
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
                            let url;
                            if(source.url){
                                console.log(`├── Downloading ${appText}`);
                                ({ url } = source);
                            }
                            else if(source.github){
                                console.log(`├── Fetching ${appText}`);
                                url = `https://api.github.com/repos/${source.github}/releases/latest`;
                            }
                            const etag = cache[source.id]?.etag;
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
                            if(response.status === 304)
                                return console.log(`├── Canceled ${appText} : unmodified`);
                            if(!cache[source.id])
                                cache[source.id] = {};
                            cache[source.id].etag = response.headers['etag'];
                            if(source.url)
                                console.log(`├── Downloaded ${appText}`);
                            if(source.github){
                                if(cache[source.id].id === response.data['id'])
                                    return console.log(`├── Canceled ${appText} : unmodified`);
                                cache[source.id].id = response.data['id'];
                                console.log(`├── Fetched ${appText}`);
                            }
                            return response;
                        });
                    if(!response) return;
                    if(source.url)
                        Readable.toWeb(response.data).pipeTo(
                            (await Deno.open(
                                `./data/${crypto.randomUUID()}.deb`,
                                { create: true, write: true }
                            )).writable
                        );
                    else if(source.github)
                        await queue.addAll(
                            response.data['assets']
                                .filter(item => item['name'].endsWith('.deb') && (!source.filter || item['name'].includes(source.filter)))
                                .map((item, fileIndex) => async () => {
                                    const appText = `'${app.name}' (${app.sources.length > 1 ? `source #${sourceIndex + 1}, ` : ''}file #${fileIndex + 1})`;
                                    console.log(`├── Downloading ${appText}`);
                                    Readable.toWeb((await axios({
                                        url: item['browser_download_url'],
                                        responseType: 'stream'
                                    })).data).pipeTo(
                                        (await Deno.open(
                                            `./data/${source.id}-${fileIndex}.deb`,
                                            { create: true, write: true }
                                        )).writable
                                    );
                                    console.log(`├── Downloaded ${appText}`);
                                })
                        );
                }
            )
        )
    );
    await Deno.writeTextFile(cachePath, JSON.stringify(cache, null, 4));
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
}
let updatingPackages;

fastify.get(
    '/Packages',
    async () => {
        if(updatingPackages)
            return updatingPackages;
        updatingPackages = updatePackages();
        const result = await updatingPackages;
        setTimeout(() => updatingPackages = undefined, 60000);
        return result;
    }
);

fastify.get(
    '/data/:fileName',
    async (request, reply) => reply.send(await Deno.readFile(`./data/${request.params.fileName}`))
);

await fastify.listen({ port });
console.log(`Listening to localhost:${port}`);