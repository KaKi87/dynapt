import { join as joinPath } from 'node:path';

export default async ({
    outputPath,
    name
}) => {
    const debPath = joinPath(outputPath, `${name}.deb`);

    const
        proc = Bun.spawn(['dpkg-deb', '-Zgzip', '--threads-max=1', '--build', joinPath(outputPath, name)]),
        stdout = await new Response(proc.stdout).text(),
        stderr = await new Response(proc.stderr).text();
    await proc.exited;

    if(stdout === `dpkg-deb: building package '${name}' in '${debPath}'.\n`)
        return debPath;

    throw new Error(stderr);
};