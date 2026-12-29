import { join as joinPath } from 'node:path';
import { mkdir } from 'node:fs/promises';

import { ELFInfo } from 'readelf.js';

export default async ({
    inputPath,
    outputPath,
    patterns = [
        '*.desktop',
        '*.png',
        '*.jpg',
        '*.jpeg',
        '*.svg',
        'usr/share/icons/hicolor/*/apps/*.png',
        'usr/share/icons/hicolor/*/apps/*.jpg',
        'usr/share/icons/hicolor/*/apps/*.jpeg',
        'usr/share/icons/hicolor/*/apps/*.svg'
    ]
}) => {
    const
        buffer = Buffer.from(await Bun.file(inputPath).arrayBuffer()),
        elfInfo = new ELFInfo(buffer),
        squashfsOffset = Number(elfInfo.fileHeader.e_shoff) + elfInfo.fileHeader.e_ehsize * elfInfo.fileHeader.e_shnum,
        paths = [],
        dwarfsOffset = buffer.indexOf('DWARFS\x02', squashfsOffset);

    if(dwarfsOffset !== -1){
        const squashfsRoot = joinPath(outputPath, 'squashfs-root');
        await mkdir(squashfsRoot, { recursive: true });
        await Bun.spawn([
            'dwarfsextract',
            '-O',
            String(dwarfsOffset),
            '-i',
            inputPath,
            '-o',
            squashfsRoot,
            ...patterns.flatMap(_ => ['--pattern', _])
        ]).exited;
        for await (const entry of new Bun.Glob('**/*').scan({ cwd: squashfsRoot, onlyFiles: true }))
            paths.push(entry);
    }
    else {
        paths.push(
            ...(await new Response(Bun.spawn([
                'unsquashfs',
                '-ll',
                '-o',
                squashfsOffset,
                inputPath,
                ...patterns
            ]).stdout).text())
                .split('\n')
                .filter(_ => _.length && !_.startsWith('d'))
                .map(_ => {
                    _ = _.split(/\s+/);
                    return _[7] || _[5]?.slice(14);
                })
                .filter(Boolean)
        );

        await Bun.spawn(
            [
                'unsquashfs',
                '-f',
                '-o',
                squashfsOffset,
                inputPath,
                ...paths
            ],
            {
                cwd: outputPath
            }
        ).exited;
    }

    return paths.map(_ => `squashfs-root/${_}`);
};