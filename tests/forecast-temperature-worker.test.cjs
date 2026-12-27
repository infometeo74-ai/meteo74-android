const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../app/src/main/assets/web');
const source=name=>fs.readFileSync(path.join(dir,name),'utf8');
const T=require(path.join(dir,'forecast-temperature.js'));
const sites=['towns','thermal-points','region'].flatMap(n=>require(path.join(dir,'assets/forecast',n+'.json')));
const bytes=new Uint8Array(fs.readFileSync(path.join(dir,'assets/forecast/altitudes.bin'))).buffer;

test('grille asynchrone identique, tableaux transférés et worker libéré',async()=>{
    let terminated=0,transferred=0;
    class Worker {
        constructor(file){this.file=file;}
        postMessage(input){
            const scope=vm.createContext({
                onmessage:null,
                importScripts:name=>vm.runInContext(source(name),scope),
                postMessage:(result,buffers)=>{
                    transferred=buffers.length;
                    const data=structuredClone(result,{transfer:buffers});
                    this.onmessage({data});
                }
            });
            vm.runInContext(source(this.file),scope);
            scope.onmessage({data:structuredClone(input)});
        }
        terminate(){terminated++;}
    }
    const page={Worker,setTimeout,clearTimeout,performance};
    vm.runInNewContext(source('forecast-temperature.js'),page);
    const actual=await page.ForecastTemperature.prepareAsync(bytes,sites);
    assert.equal(terminated,1);
    assert.equal(transferred,5);
    assert.deepEqual(actual,T.prepare(bytes,sites));
});

test('le repli et le relief par tranches préservent les altitudes sans bloquer toute la grille',async()=>{
    const expected=T.prepare(bytes,sites);
    const sample=(lat,lon)=>lon<6?null:{z:500+lat*lon};
    for(const Worker of [undefined,class {postMessage(){this.onerror({preventDefault(){}});}terminate(){}}]){
        let ticks=0,pauses=0;
        const page={Worker,setTimeout,clearTimeout,performance:{now:()=>ticks++},scheduler:{yield:async()=>pauses++}};
        vm.runInNewContext(source('forecast-temperature.js'),page);
        const api=page.ForecastTemperature;
        const plan=await api.prepareAsync(bytes,sites);
        assert.ok(pauses>1);
        assert.deepEqual(structuredClone(plan),expected);
        pauses=0;
        const refined=await api.withTerrainAsync(plan,sample);
        assert.ok(pauses>1);
        assert.deepEqual(structuredClone(refined),T.withTerrain(expected,sample));
        assert.deepEqual(structuredClone(plan),expected);
        await assert.rejects(api.prepareAsync(new ArrayBuffer(8),sites),/Relief thermique incomplet/);
    }
});
