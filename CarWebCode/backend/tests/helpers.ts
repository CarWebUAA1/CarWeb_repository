import routes from "../src/routes/index.ts";
import { Server } from "../src/server.ts";

export const app = () => new Server({ port: 0, routes }).server;
