import { readFile } from 'node:fs/promises';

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
        elfInfo = new ELFInfo(await readFile(inputPath)),
        squashfsOffset = Number(elfInfo.fileHeader.e_shoff) + elfInfo.fileHeader.e_ehsize * elfInfo.fileHeader.e_shnum,
        paths = (await new Response(Bun.spawn([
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
            });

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

    return paths.map(_ => `squashfs-root/${_}`);
};