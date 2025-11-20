import {
    join as joinPath
} from 'node:path';
import {
    copyFile,
    mkdir,
    readFile,
    writeFile
} from 'node:fs/promises';

import dedent from 'dedent';

import extractAppimage from './extractAppimage.js';
import getBinArchitecture from './getBinArchitecture.js';
import buildDeb from './buildDeb.js';

export default async ({
    inputPath,
    outputPath,
    fallbackVersion,
    bin
}) => {
    await mkdir(outputPath, { recursive: true });

    const
        paths = await extractAppimage({
            inputPath,
            outputPath
        }),
        desktopPath = joinPath(outputPath, paths.find(_ => _.endsWith('.desktop'))),
        iconPath = joinPath(outputPath, paths.find(_ => /(png|jpe?g|svg)$/.test(_))),
        packageName = desktopPath
            .slice(desktopPath.lastIndexOf('/') + 1, -8)
            .replace(/[^A-Za-z0-9]/g, '-')
            .toLocaleLowerCase(),
        [desktopText] = await Promise.all([
            (async () => (await readFile(desktopPath, 'utf8'))
                .replace(/Exec=[^\s]+/, `Exec=/opt/${packageName}/${packageName}.AppImage`)
                .replace(/Icon=.+/, `Icon=/opt/${packageName}/${packageName}.png`))(),
            ...[
                '/usr/share/applications',
                `/opt/${packageName}`,
                '/DEBIAN',
                ...bin ? ['/usr/bin'] : []
            ].map(_ => mkdir(joinPath(outputPath, packageName, _), { recursive: true }))
        ]),
        version = desktopText.match(/X-AppImage-Version=(.+)/)?.[1],
        architecture =
            {
                'x86_64': 'amd64',
                'aarch64': 'arm64'
            }[desktopText.match(/X-AppImage-Arch=(.+)/)?.[1]]
            ||
            await getBinArchitecture(inputPath),
        description = desktopText.match(/Comment=(.+)/)?.[1];

    await Promise.all([
        writeFile(joinPath(outputPath, packageName, `/usr/share/applications/${packageName}.desktop`), desktopText),
        copyFile(iconPath, joinPath(outputPath, packageName, `/opt/${packageName}/${packageName}.png`)),
        copyFile(inputPath, joinPath(outputPath, packageName, `/opt/${packageName}/${packageName}.AppImage`)),
        writeFile(joinPath(outputPath, packageName, '/DEBIAN/control'), dedent`
            Package: ${packageName}
            Version: ${/^[0-9]/.test(version) ? version : fallbackVersion}
            Architecture: ${architecture}
            Maintainer: unknown
            Description: ${description || 'unknown'}\n
        `),
        ...bin ? [
            Bun.spawn(
                [
                    'ln',
                    '-s',
                    `../../opt/${packageName}/${packageName}.AppImage`,
                    `./${bin}`
                ],
                {
                    cwd: joinPath(outputPath, packageName, `/usr/bin`)
                }
            ).exited
        ] : []
    ]);

    return buildDeb({
        outputPath,
        name: packageName
    });
};