import {dataRoot} from './config.js'
const root=new URL(dataRoot||'./',location.href)
if(!['http:','https:'].includes(root.protocol)||root.username||root.password||root.search||root.hash)
 throw Error('Expected a data base URL without credentials, query or fragment')
if(!root.pathname.endsWith('/'))root.pathname+='/'
export const base=root.href
export const getData=(path,options)=>fetch(base+path,options)
