const fs = require('node:fs');

fs.writeFileSync('owned-process.json', JSON.stringify({ pid: process.pid, parentPid: process.ppid }));
setInterval(() => {}, 1000);
