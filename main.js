import { program } from 'npm:commander@^12';

import { serve } from './src/server.js';

{
    const
        prependMetadata = (message, isError) => {
            const metadata = `${isError ? '[!]' : '   '} [${new Date().toLocaleString()}] `;
            return `${metadata}${(message?.stack || message)?.toString().split('\n').join(`\n${' '.repeat(metadata.length)}`)}`;
        },
        consoleLog = console.log,
        consoleError = console.error,
        writeLogFile = message => Deno.writeTextFile(
            './dynapt.log',
            `${message}\n`,
            {
                create: true,
                append: true
            }
        );
    console.log = message => {
        message = prependMetadata(message);
        consoleLog(message);
        writeLogFile(message);
    };
    console.error = message => {
        if(message === 'Not implemented: Server.setTimeout()') return;
        message = prependMetadata(message, true);
        consoleError(message);
        writeLogFile(message);
    };
}

program
    .command('serve', { isDefault: true })
    .action(serve);

program
    .command('clean')
    .action(async () => {
        await new Deno.Command('bash', { args: ['-c', 'rm -r ./cache.json ./data/*'] }).output();
        console.log('✓ Cache cleaned');
    });

program.parse();