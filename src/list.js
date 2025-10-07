import { join as joinPath } from 'https://deno.land/std@0.224.0/path/mod.ts';
import AsciiTable from 'npm:ascii-table@0.0.9';

import dirname from '../dirname.js';
import { getConfig } from './getConfig.js';
import Loxer from '../lib/loxer.js';

const dataPath = joinPath(dirname, './data');

export default async () => {
    let dataFiles;
    try {
        dataFiles = await Promise
            .resolve(Deno.readDir(dataPath))
            .then(_ => Array.fromAsync(_))
    }
    catch {}
    const
        { apps } = await getConfig(),
        packages = dataFiles ? await Promise.all(
            dataFiles
                .filter(({ name }) => name.endsWith('.package'))
                .map(({ name }) => (async () => {
                    const data = await Promise
                        .resolve(joinPath(dataPath, name))
                        .then(_ => Deno.readTextFile(_))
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
            .resolve(new Deno.Command('apt', { args: ['list', '--installed', ...packages.map(_ => _.name)] }))
            .then(_ => _.output())
            .then(_ => _.stdout)
            .then(_ => new TextDecoder().decode(_).split('\n'))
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
                apps.flatMap(app => {
                    const appPackages = packages.filter(({ fileName }) => fileName.startsWith(`${app.id}-`));
                    if(!appPackages.length)
                        return [[app.name, ' ', ' ', ' ', ' ']];
                    return appPackages.map(packageData => [app.name, packageData.name, packageData.architecture, packageData.version, packageData.installedVersion]);
                })
            )
            .toString()
    );
};