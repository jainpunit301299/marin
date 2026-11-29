module.exports = {
  apps: [
    {
      name: 'ptrm-backend',
      cwd: __dirname + '/../../backend',
      script: 'dist/index.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: 4000,
      },
    },
  ],
};
