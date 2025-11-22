import { join as joinPath } from 'node:path';
import {
    readdir,
    readFile
} from 'node:fs/promises';

import AsciiTable from 'ascii-table';

import dirname from '../dirname.js';
import {
    getConfig,
    filterApps
} from './getConfig.js';
import Loxer from '../lib/loxer.js';

const dataPath = joinPath(dirname, './data');

export default async () => {
    let dataFiles;
    try {
        dataFiles = await readdir(dataPath, { withFileTypes: true });
    }
    catch {}
    const
        config = await getConfig(),
        packages = dataFiles ? await Promise.all(
            dataFiles
                .filter(({ name }) => name.endsWith('.package'))
                .map(({ name }) => (async () => {
                    const data = await Promise
                        .resolve(joinPath(dataPath, name))
                        .then(_ => readFile(_, 'utf8'))
                        .then(_ => _.split('\n'));
                    return {
                        fileName: name,
                        name: data[0].slice(9),
                        version: data[1].slice(9),
                        architecture: data[2].slice(14)
                    };
                })())
        ) : [];
    if(packages) for(
        const line
        of await Promise
            .resolve(Bun.spawn(['apt', 'list', '--installed', ...packages.map(_ => _.name)], { stderr: 'ignore' }))
            .then(_ => new Response(_.stdout).text())
            .then(_ => _.split('\n'))
    ){
        const [name,, version, architecture] = line.split(/[/ ]/);
        const packageData = packages.find(packageData => packageData.name === name && packageData.architecture === architecture);
        if(packageData)
            packageData.installedVersion = version;
    }

    Loxer.log(
        new AsciiTable()
            .setHeading('App', 'Package name', 'Package architecture', 'Available version', 'Installed version')
            .addRowMatrix(
                filterApps(config).flatMap(app => {
                    const appPackages = packages.filter(({ fileName }) => fileName.startsWith(`${app.id}-`));
                    if(!appPackages.length)
                        return [[app.name, ' ', ' ', ' ', ' ']];
                    return appPackages.map(packageData => [app.name, packageData.name, packageData.architecture, packageData.version, packageData.installedVersion]);
                })
            )
            .toString()
    );
};