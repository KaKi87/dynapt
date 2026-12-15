import { join as joinPath } from 'node:path';
import {
    appendFile
} from 'node:fs/promises';

import stripAnsi from 'strip-ansi';

import Loxer from '../lib/loxer.js';
import dirname from '../dirname.js';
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
            if(process.env.VERBOSE) consoleError(process.stderr.isTTY ? `\r\x1b[K${message}` : message);
            writeLogFile(stripAnsi(message));
        };
    }

    let updatingPackages, updatingPackagesTimeout;

    const
        routes = {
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
        },
        send = (code, message, headers) => process.stdout.write(
            `${code} ${message}\n${Object.entries(headers).map(([key, value]) => `${key}: ${value}\n`).join('')}\n`
        ),
        acquire = async ({ URI: url, Filename: filename }) => {
            const
                path = decodeURIComponent(new URL(url).pathname),
                [, directoryName, fileName] = path.match(/^\/data\/((?!\.\.\/)[^/]+)\/([^/]+)$/) || [],
                handler = routes[directoryName ? '/data/:directoryName/:fileName' : path],
                response = await handler({ method: 'GET', url, params: { directoryName, fileName } });
            send(201, 'URI Done', { URI: url, Filename: filename, Size: await Bun.write(filename, response) });
        };

    send(100, 'Capabilities', { Version: '1.2' });

    {
        const pending = [];
        let headers = {};
        for await (const line of console){
            if(line){
                const [key, value] = line.split(/: (.*)/s);
                headers[key] = value;
            }
            else {
                const request = headers;
                headers = {};
                if(request.URI)
                    pending.push(acquire(request).catch(error => send(400, 'URI Failure', { URI: request.URI, Message: error.message.split('\n')[0] })));
            }
        }
        await Promise.all(pending);
        process.exit();
    }
};