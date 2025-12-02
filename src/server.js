import { join as joinPath } from 'node:path';
import {
    appendFile
} from 'node:fs/promises';

import stripAnsi from 'strip-ansi';

import Loxer from '../lib/loxer.js';
import dirname from '../dirname.js';
import { getConfig } from './getConfig.js';
import { updatePackages } from './updatePackages.js';

const logRequest = request => Loxer.module('Bun.serve').log(`${request.method} ${request.url}`);

export const serve = async () => {
    {
        const
            prependTimestamp = (message) => {
                const metadata = `[${new Date().toLocaleString()}] `;
                return `${metadata}${message}`;
            },
            consoleLog = console.log,
            consoleError = console.error,
            writeLogFile = message => appendFile(
                joinPath(dirname, './dynapt.log'),
                `${message}\n`
            );
        console.log = message => {
            message = prependTimestamp(message);
            consoleLog(message);
            writeLogFile(stripAnsi(message));
        };
        console.error = message => {
            message = prependTimestamp(message);
            consoleError(message);
            writeLogFile(stripAnsi(message));
        };
    }

    const
        {
            port
        } = await getConfig();

    let updatingPackages, updatingPackagesTimeout;

    Bun.serve({
        port,
        idleTimeout: 0,
        routes: {
            '/Packages': async request => {
                logRequest(request);
                if(!updatingPackages)
                    updatingPackages = updatePackages();
                const { packagesData } = await updatingPackages;
                clearTimeout(updatingPackagesTimeout);
                updatingPackagesTimeout = setTimeout(() => updatingPackages = undefined, 60000);
                return new Response(packagesData);
            },
            '/Release': async request => {
                logRequest(request);
                if(!updatingPackages)
                    updatingPackages = updatePackages();
                const { releaseData } = await updatingPackages;
                clearTimeout(updatingPackagesTimeout);
                updatingPackagesTimeout = setTimeout(() => updatingPackages = undefined, 60000);
                return new Response(releaseData);
            },
            '/data/:directoryName/:fileName': request => {
                logRequest(request);
                return Promise
                    .resolve(joinPath(dirname, `./data/${request.params.directoryName}/${request.params.fileName}`))
                    .then(Bun.file)
                    .then(file => new Response(file));
            }
        }
    });

    Loxer.module('Bun.serve').log(`Listening to localhost:${port}`);
};