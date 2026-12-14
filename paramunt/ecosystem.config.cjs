module.exports = {
  apps: [{
    name: 'farhan',
    script: 'server.ts',
    interpreter: 'npx',
    interpreter_args: 'tsx',
    env: {
      NODE_ENV: 'production',
      PORT: 3000,
    },
    env_file: '.env',
  }],
};
