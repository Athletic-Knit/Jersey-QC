// The three stages and what each one runs, for the Node server (server/app.js) and vite.config.stage.js.
//   production   port 5173, data\hub.json        the floor (no replay; the database only with DATABASE_URL)
//   testing      port 5175, data\hub.json        C:\JerseyQC-testing
//   development  port 5174, data\hub-test.json   the development folder
// vite.config.stage.js reads this same list; tools\stage.ps1 keeps its own copy of the ports ($ports), so a port
// changed here is changed there too. Guide: docs/NODE-SERVER.md.
export const STAGES = {
  production:  { port: 5173, data: "hub.json" },
  development: { port: 5174, data: "hub-test.json" },
  testing:     { port: 5175, data: "hub.json" },
};
export const stageNames = () => Object.keys(STAGES);
