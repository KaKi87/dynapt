import { Loxer } from 'npm:loxer';

{
    const consoleLog = console.log;
    console.log = message => {
        if(message.includes?.('Loxer initialized')) return;
        consoleLog(message);
    };
}

Loxer.init({
    dev: true,
    modules: {
        'fastify': { fullName: 'Fastify' }
    }
});

export default Loxer;