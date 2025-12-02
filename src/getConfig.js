import { join as joinPath } from 'node:path';

import Joi from 'joi';

import dirname from '../dirname.js';
import Loxer from '../lib/loxer.js';

const
    configPath = joinPath(dirname, './config.json'),
    csvSchema = Joi
        .extend({
            type: '_',
            base: Joi.array(),
            coerce: _ => ({ value: _.split(',').filter(Boolean) })
        })._(),
    csvAppsSchema = csvSchema
        .min(1)
        .unique()
        .items(Joi.valid(Joi.ref(
            '/apps',
            { in: true, adjust: _ => _.map(({ name }) => name) }
        )));

export const
    getConfig = async () => {
        let configText, isChanged;
        try {
            configText = await Bun.file(configPath).text();
        }
        catch {
            Loxer.log('Not configured');
            process.exit(1);
        }
        const
            config = await Promise
                .resolve(configText)
                .then(JSON.parse)
                .then(_ =>
                    Joi
                        .object({
                            port: Joi.number().integer().positive().required(),
                            concurrency: Joi.number().integer().positive().allow(null),
                            apps: Joi.array().items(
                                Joi
                                    .object({
                                        name: Joi.string().required(),
                                        id: Joi.string().uuid().default(() => {
                                            isChanged = true;
                                            return crypto.randomUUID();
                                        }),
                                        url: Joi.string().uri({ scheme: 'https' }),
                                        jq: Joi.string(),
                                        github: Joi.object({
                                            repo: Joi.string().regex(/^[\w.-]+\/[\w.-]+$/).required(),
                                            filter: Joi.string(),
                                            prerelease: Joi.boolean()
                                        }),
                                        appimage: [
                                            Joi.boolean().valid(true),
                                            Joi.object({
                                                bin: Joi.string()
                                            }).min(1)
                                        ]
                                    })
                                    .xor('url', 'github')
                                    .with('jq', 'url')
                            ),
                            githubAccessToken: Joi.string()
                        })
                        .validateAsync(_)
                ),
            {
                GITHUB_ACCESS_TOKEN,
                APP_WHITELIST,
                APP_BLACKLIST
            } = await Joi.object({
                GITHUB_ACCESS_TOKEN: Joi.string(),
                APP_WHITELIST: csvAppsSchema,
                APP_BLACKLIST: csvAppsSchema,
            }).options({ allowUnknown: true }).validateAsync(process.env);
        if(isChanged)
            await Promise
                .resolve(JSON.stringify(config, null, 4))
                .then(_ => Bun.write(configPath, _));
        return {
            ...config,
            ...config.githubAccessToken ? {} : {
                githubAccessToken: GITHUB_ACCESS_TOKEN
            },
            APP_WHITELIST,
            APP_BLACKLIST
        };
    },
    filterApps = ({
        apps,
        APP_WHITELIST,
        APP_BLACKLIST
    }) => {
        if(APP_WHITELIST)
            return apps.filter(({ name }) => APP_WHITELIST.includes(name));
        if(APP_BLACKLIST)
            return apps.filter(({ name }) => !APP_BLACKLIST.includes(name));
        return apps;
    };