import { program, Option } from 'commander';

import Loxer from './lib/loxer.js';
import { serve } from './src/server.js';
import dirname from './dirname.js';
import list from './src/list.js';
import { updatePackages } from './src/updatePackages.js';
import extractAppimage from './lib/extractAppimage.js';

const version = isHighlight => (isHighlight ? Loxer.highlight() : Loxer).log(`dynapt ${process.env.DYNAPT_VERSION}`);

program
    .name('dynapt')
    .description('Dynamic APT repository')
    .allowExcessArguments(false)
    .addOption(new Option('--is-compiled').hideHelp())
    .addOption((() => {
        const option = new Option('-v, --version', 'Print version');
        option.flags = '-v, -V, --version';
        return option;
    })())
    .addOption(new Option('-V').hideHelp())
    .action(options => {
        if(options.V || options.version) return version();
        version(true);
        return serve();
    });

program
    .command('version', { hidden: true })
    .description('Print version')
    .action(() => version());

program
    .command('serve')
    .description('Run APT repository server')
    .action(() => {
        version(true);
        return serve();
    });

program
    .command('clean')
    .description('Clean cache')
    .action(async () => {
        // Wildcard doesn't work without bash.
        await Bun.spawn(['bash', '-c', 'rm -r ./cache.json ./data/*'], { cwd: dirname }).exited;
        Loxer.log('✓ Cache cleaned');
    });

program
    .command('list')
    .description('List packages')
    .action(list);

program
    .command('update')
    .description('Update packages')
    .action(updatePackages);

{
    const _ = program.command('dev', { hidden: true });
    _
        .command('extract-appimage')
        .argument('<inputPath>')
        .argument('[patterns...]')
        .action(async (
            inputPath,
            patterns
        ) => extractAppimage({
            inputPath,
            patterns: patterns.length ? patterns : undefined
        }));
}

program.parse();