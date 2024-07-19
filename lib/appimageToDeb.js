import {
    join as joinPath
} from 'https://deno.land/std@0.224.0/path/mod.ts';
import dedent from 'npm:dedent';

export default async (
    inputPath,
    outputPath,
    {
        fallbackVersion,
        bin
    } = {}
) => {
    const extract = async pattern => {
        const path = joinPath(
            outputPath,
            new TextDecoder().decode((await (new Deno.Command(
                inputPath,
                {
                    args: ['--appimage-extract', pattern],
                    cwd: outputPath
                }
            )).output()).stdout).trim()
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
            extract('*.png')
        ]),
        packageName = desktopPath.slice(desktopPath.lastIndexOf('/') + 1, -8).toLocaleLowerCase(),
        [desktopText] = await Promise.all([
            (async () => (await Deno.readTextFile(desktopPath))
                .replace('AppRun', `/opt/${packageName}/${packageName}.AppImage`)
                .replace(/Icon=.+/, `Icon=/opt/${packageName}/${packageName}.png`))(),
            (async () => {
                let pngSymlinkPath;
                try {
                    pngSymlinkPath = await Deno.readLink(pngPath);
                }
                catch(_){}
                if(pngSymlinkPath)
                    pngPath = await extract(pngSymlinkPath);
            })(),
            ...[
                '/usr/share/applications',
                `/opt/${packageName}`,
                '/DEBIAN',
                ...bin ? ['/usr/bin'] : []
            ].map(_ => Deno.mkdir(joinPath(outputPath, packageName, _), { recursive: true }))
        ]),
        version = desktopText.match(/X-AppImage-Version=(.+)/)?.[1],
        description = desktopText.match(/Comment=(.+)/)?.[1],
        debPath = joinPath(outputPath, `${packageName}.deb`);

    let architecture = {
        'x86_64': 'amd64',
        'aarch64': 'arm64'
    }[desktopText.match(/X-AppImage-Arch=(.+)/)?.[1]];
    if(!architecture){
        architecture = {
            'x86-64': 'amd64',
            'aarch64': 'arm64'
        }[new TextDecoder().decode((await (new Deno.Command(
            'file',
            {
                args: [inputPath]
            }
        )).output()).stdout).split(',')[1].split(' ').slice(-1)[0]];
    }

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

    let {
        stdout,
        stderr
    } = await new Deno.Command('dpkg-deb', { args: ['--build', joinPath(outputPath, packageName)] }).output();
    stdout = new TextDecoder().decode(stdout);
    stderr = new TextDecoder().decode(stderr);

    if(stdout === `dpkg-deb: building package '${packageName}' in '${debPath}'.\n`)
        return debPath;

    throw new Error(stderr);
};