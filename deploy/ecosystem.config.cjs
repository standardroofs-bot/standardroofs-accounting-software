module.exports = {
  apps: [
    {
      name: "srbooks-erp",
      cwd: "/srv/srbooks/current",
      script: ".next/standalone/server.js",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      max_memory_restart: "1500M",
      env: {
        NODE_ENV: "production",
        PORT: "3000",
        HOSTNAME: "127.0.0.1",
      },
      out_file: "/srv/srbooks/shared/logs/pm2-out.log",
      error_file: "/srv/srbooks/shared/logs/pm2-error.log",
      merge_logs: true,
      log_date_format: "YYYY-MM-DD HH:mm:ss Z",
    },
  ],
};
