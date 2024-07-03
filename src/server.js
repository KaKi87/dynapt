import createFastify from 'npm:fastify@^4';

import { getConfig } from '../src/getConfig.js';
import { updatePackages } from '../src/updatePackages.js';

export const serve = async () => {
    const
        {
            port
        } = await getConfig(),
        fastify = createFastify();

    fastify.setErrorHandler((error, _, reply) => {
        console.error(error);
        reply.status(500).send();
    });

    let updatingPackages, updatingPackagesTimeout;

    fastify.get(
        '/Packages',
        async () => {
            if(updatingPackages)
                return updatingPackages;
            updatingPackages = updatePackages();
            const result = await updatingPackages;
            clearTimeout(updatingPackagesTimeout);
            updatingPackagesTimeout = setTimeout(() => updatingPackages = undefined, 60000);
            return result;
        }
    );

    fastify.get(
        '/data/:fileName',
        async (request, reply) => reply.send(await Deno.readFile(`./data/${request.params.fileName}`))
    );
    fastify.get(
        '/data/:directoryName/:fileName',
        async (request, reply) => reply.send(await Deno.readFile(`./data/${request.params.directoryName}/${request.params.fileName}`))
    );

    await fastify.listen({ port });
    console.log(`Listening to localhost:${port}`);
};