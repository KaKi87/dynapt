import { join as joinPath } from 'node:path';

export default
    process.env.IS_COMPILED === 'true'
        ? joinPath(process.execPath, '..')
        : import.meta.dirname;