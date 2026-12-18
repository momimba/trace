import {serve} from '../phase1/server.mjs'
import {handler} from '../api/duel.mjs'
import {localPairs} from './inventory.mjs'
import {sqliteStore} from './store.mjs'
import history from '../build/duel-local/api/history.js'
import crank from '../build/duel-local/api/crank.js'

const store=await sqliteStore('build/duels.sqlite')
const duel=handler(store,localPairs,task=>void task)
serve({dir:'build/duel-local/public',port:Number(process.env.PORT||4321),
  handlers:{'/api/duel':duel,'/api/crank':crank,'/api/history':history}})
