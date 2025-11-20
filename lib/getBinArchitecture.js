export default async path => ({
    'x86-64': 'amd64',
    'aarch64': 'arm64'
})[(await new Response(Bun.spawn([
    'file',
    path
]).stdout).text()).split(',')[1].split(' ').slice(-1)[0]];