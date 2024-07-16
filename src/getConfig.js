import { join as joinPath } from 'https://deno.land/std@0.224.0/path/mod.ts';
import Joi from 'npm:joi@^17';

import dirname from '../dirname.js';

const configPath = joinPath(dirname, './config.json');

export const getConfig = async () => {
    let configText;
    try {
        configText = await Deno.readTextFile(configPath);
    }
    catch {
        console.log('Not configured');
        Deno.exit(1);
    }
    const
        config = await Joi.object({
            port: Joi.number().integer().positive().required(),
            concurrency: Joi.number().integer().positive().allow(null),
            apps: Joi.array().items(
                Joi.object({
                    name: Joi.string().required(),
                    sources: Joi.array().items(
                        Joi.object({
                            id: Joi.string().uuid(),
                            url: Joi.string().uri({ scheme: 'https' }),
                            github: Joi.string().regex(/^[\w.-]+\/[\w.-]+$/),
                            filter: Joi.string(),
                            isAppimage: Joi.boolean()
                        }).xor('url', 'github').with('filter', 'github')
                    ).min(1).required()
                })
            )
        }).validateAsync(JSON.parse(configText)),
        sourcesWithoutId = config.apps.flatMap(app => app.sources).filter(source => !source.id);
    if(sourcesWithoutId.length){
        sourcesWithoutId.forEach(source => source.id = crypto.randomUUID());
        await Deno.writeTextFile(configPath, JSON.stringify(config, null, 4));
    }
    return config;
};