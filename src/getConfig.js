import Joi from 'npm:joi@^17';

const configPath = './config.json';

export const getConfig = async () => Joi.object({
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
                    filter: Joi.string()
                }).xor('url', 'github').with('filter', 'github')
            ).min(1).required()
        })
    )
}).validateAsync(JSON.parse(await Deno.readTextFile(configPath)));