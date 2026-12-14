import { Loxer } from 'loxer';

{
    const consoleLog = console.error;
    console.error = message => {
        if(message.includes?.('Loxer initialized')) return;
        consoleLog(message);
    };
}

Loxer.init({
    dev: true,
    modules: {
        'Bun.serve': { fullName: 'Bun.serve' }
    }
});

export default Loxer;