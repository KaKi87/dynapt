import { join as joinPath } from 'https://deno.land/std@0.224.0/path/mod.ts';
import stripAnsi from 'npm:strip-ansi';
import createFastify from 'npm:fastify@^4';

import Loxer from '../lib/loxer.js';
import dirname from '../dirname.js';
import { getConfig } from './getConfig.js';
import { updatePackages } from './updatePackages.js';

export const serve = async () => {
    {
        const
            prependTimestamp = (message) => {
                const metadata = `[${new Date().toLocaleString()}] `;
                return `${metadata}${message}`;
            },
            consoleLog = console.log,
            consoleError = console.error,
            writeLogFile = message => Deno.writeTextFile(
                joinPath(dirname, './dynapt.log'),
                `${message}\n`,
                {
                    create: true,
                    append: true
                }
            );
        console.log = message => {
            message = prependTimestamp(message);
            consoleLog(message);
            writeLogFile(stripAnsi(message));
        };
        console.error = message => {
            if(message === 'Not implemented: Server.setTimeout()') return;
            message = prependTimestamp(message);
            consoleError(message);
            writeLogFile(stripAnsi(message));
        };
    }

    const
        {
            port
        } = await getConfig(),
        fastify = createFastify();

    fastify.addHook('preHandler', (request, _, done) => {
        Loxer.module('fastify').log(`${request.method} ${request.url}`);
        done();
    });
    fastify.setErrorHandler((error, _, reply) => {
        Loxer.module('fastify').error(error);
        reply.status(500).send();
    });

    let updatingPackages, updatingPackagesTimeout;

    fastify.get(
        '/Packages',
        async () => {
            if(!updatingPackages)
                updatingPackages = updatePackages();
            const { packagesData } = await updatingPackages;
            clearTimeout(updatingPackagesTimeout);
            updatingPackagesTimeout = setTimeout(() => updatingPackages = undefined, 60000);
            return packagesData;
        }
    );

    fastify.get(
        '/Release',
        async () => {
            if(!updatingPackages)
                updatingPackages = updatePackages();
            const { releaseData } = await updatingPackages;
            clearTimeout(updatingPackagesTimeout);
            updatingPackagesTimeout = setTimeout(() => updatingPackages = undefined, 60000);
            return releaseData;
        }
    );

    fastify.get(
        '/data/:directoryName/:fileName',
        (request, reply) => Promise
            .resolve(joinPath(dirname, `./data/${request.params.directoryName}/${request.params.fileName}`))
            .then(_ => Deno.readFile(_))
            .then(_ => reply.send(_))
    );

    await fastify.listen({ port });
    Loxer.module('fastify').log(`Listening to localhost:${port}`);
};