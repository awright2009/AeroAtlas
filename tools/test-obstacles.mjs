import assert from 'node:assert/strict'
globalThis.location={href:'http://localhost/'}
const {bandOf,visibleTiles}=await import('../obstacles.js')
assert.deepEqual([0,999,1000,1999,2000,14947].map(bandOf),[0,0,1,1,2,14])
const b={getWest:()=>179,getEast:()=>181,getNorth:()=>0,getSouth:()=>-1}
const index={zoom:8,tiles:{'255/128':'a','0/128':'b'},tileBands:{'255/128':[0],'0/128':[1,14]}}
assert.deepEqual(visibleTiles(index,b,new Set([0])),['b'])
assert.deepEqual(visibleTiles(index,b,new Set([0,1,14])),[])
assert.deepEqual(visibleTiles(index,b),['a','b'])
const {symbolKey}=await import('../obstacles.js')
assert.equal(symbolKey('TOWER',1000,1,'R','O'),'dof-spire-single-normal-verified')
assert.equal(symbolKey('TOWER',999,2,'S','U'),'dof-short-pair-bright-unknown')
assert.equal(symbolKey('WINDMILL',550,1,'H','O'),'dof-wind-single-bright-verified')
