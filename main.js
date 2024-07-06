import { program, Option } from 'npm:commander@^12';

import { serve } from './src/server.js';
import list from './src/list.js';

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

const version = _ => console.log(`dynapt ${program.opts().setVersion}`);

program
    .name('dynapt')
    .description('Dynamic APT repository')
    .allowExcessArguments(false)
    .addOption(new Option('--set-version <version>').hideHelp())
    .option('-v, -V, --version', 'Print version')
    .addOption(new Option('--version').hideHelp())
    .action(options => {
        version(options);
        if(options.V || options.version) return;
        serve();
    });

program
    .command('version', { hidden: true })
    .action(version);

program
    .command('serve')
    .action(serve);

program
    .command('clean')
    .action(async () => {
        await new Deno.Command('bash', { args: ['-c', 'rm -r ./cache.json ./data/*'] }).output();
        console.log('✓ Cache cleaned');
    });

program
    .command('list')
    .action(list);

program.parse();