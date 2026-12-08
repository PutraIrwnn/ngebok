module.exports = {
  apps: [
    {
      name: 'ngebok-ws',
      script: './dist-server/server.cjs',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '150M',
      env: {
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: 3001,
        // Set these on your VPS so ONLY your Owner account can inspect & backup registered accounts:
        // NGEBOK_ADMIN_KEY: 'ganti-dengan-kunci-rahasia-kamu',
        // NGEBOK_ADMIN_USERS: 'username_atau_NGB_ID_kamu',
      },
    },
  ],
};
