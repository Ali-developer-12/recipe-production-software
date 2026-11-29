import 'dotenv/config'; import {createApp} from './app.js'; import path from 'node:path'; import {fileURLToPath} from 'node:url';
export function startServer({port=process.env.PORT||4000,dbPath=process.env.DB_PATH,staticDir}={}){const dist=staticDir||path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../client/dist');const app=createApp({dbPath,staticDir:process.env.NODE_ENV==='production'?dist:undefined});return app.listen(port,()=>console.log(`GSN Paint server listening on ${port}`))}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))startServer();
