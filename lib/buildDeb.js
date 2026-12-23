import { join as joinPath } from 'node:path';

export default async ({
    outputPath,
    name
}) => {
    const debPath = joinPath(outputPath, `${name}.deb`);

    const
        proc = Bun.spawn(['dpkg-deb', '-Zgzip', '--threads-max=1', '--build', joinPath(outputPath, name)], { stderr: 'pipe' }),
        stderr = await new Response(proc.stderr).text();
    await proc.exited;

    if(proc.exitCode === 0)
        return debPath;

    throw new Error(stderr);
};