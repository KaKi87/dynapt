import {
    join as joinPath
} from 'https://deno.land/std@0.224.0/path/mod.ts';
import dedent from 'npm:dedent';

import getBinArchitecture from './getBinArchitecture.js';
import buildDeb from './buildDeb.js';

export default async ({
    inputPath,
    outputPath,
    fallbackVersion,
    bin
}) => {
    const extract = async pattern => {
        let path = new TextDecoder().decode((await (new Deno.Command(
            inputPath,
            {
                args: ['--appimage-extract', pattern],
                cwd: outputPath
            }
        )).output()).stdout).trim();
        if(!path) throw new Error('No path returned');
        path = joinPath(
            outputPath,
            path
        );
        let symlinkPath;
        try {
            symlinkPath = await Deno.readLink(path);
        }
        catch {}
        if(symlinkPath)
            return extract(symlinkPath);
        return path;
    };

    await Deno.mkdir(outputPath, { recursive: true });

    const
        [
            desktopPath,
            pngPath
        ] = await Promise.all([
            extract('*.desktop'),
            extract('usr/share/icons/hicolor/*/apps/*.png')
        ]),
        packageName = desktopPath.slice(desktopPath.lastIndexOf('/') + 1, -8).toLocaleLowerCase(),
        [desktopText] = await Promise.all([
            (async () => (await Deno.readTextFile(desktopPath))
                .replace('AppRun', `/opt/${packageName}/${packageName}.AppImage`)
                .replace(/Icon=.+/, `Icon=/opt/${packageName}/${packageName}.png`))(),
            ...[
                '/usr/share/applications',
                `/opt/${packageName}`,
                '/DEBIAN',
                ...bin ? ['/usr/bin'] : []
            ].map(_ => Deno.mkdir(joinPath(outputPath, packageName, _), { recursive: true }))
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
        Deno.writeTextFile(joinPath(outputPath, packageName, `/usr/share/applications/${packageName}.desktop`), desktopText),
        Deno.copyFile(pngPath, joinPath(outputPath, packageName, `/opt/${packageName}/${packageName}.png`)),
        Deno.copyFile(inputPath, joinPath(outputPath, packageName, `/opt/${packageName}/${packageName}.AppImage`)),
        Deno.writeTextFile(joinPath(outputPath, packageName, '/DEBIAN/control'), dedent `
            Package: ${packageName}
            Version: ${/^[0-9]/.test(version) ? version : fallbackVersion}
            Architecture: ${architecture}
            Maintainer: unknown
            Description: ${description || 'unknown'}\n
        `),
        ...bin ? [
            new Deno.Command(
                'ln',
                {
                    args: [
                        '-s',
                        `../../opt/${packageName}/${packageName}.AppImage`,
                        `./${bin}`
                    ],
                    cwd: joinPath(outputPath, packageName, `/usr/bin`)
                }
            ).output()
        ] : []
    ]);

    return buildDeb({
        outputPath,
        name: packageName
    });
};