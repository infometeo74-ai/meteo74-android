/* GPU presentation only. The observations stay in their original bitmaps for
   pause, inspection and the two-canvas fallback. */
(function(root){
'use strict';
function create(container){
    if(!root.WebGLRenderingContext)return null;
    const node=document.createElement('canvas');
    const gl=node.getContext('webgl',{alpha:true,premultipliedAlpha:true,antialias:false,
        depth:false,stencil:false,preserveDrawingBuffer:false,powerPreference:'low-power'});
    if(!gl)return null;
    const program=gl.createProgram();
    function shader(type,text){
        const s=gl.createShader(type);
        gl.shaderSource(s,text);gl.compileShader(s);
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error('Radar shader unavailable');
        gl.attachShader(program,s);gl.deleteShader(s);
    }
    shader(gl.VERTEX_SHADER,`
        attribute vec2 xy;
        varying vec2 uv;
        void main(){
            uv=vec2(0.5+xy.x*0.5,0.5-xy.y*0.5);
            gl_Position=vec4(xy,0.,1.);
        }`);
    shader(gl.FRAGMENT_SHADER,`
        precision highp float;
        varying vec2 uv;
        uniform sampler2D first, second, vectors, palette;
        uniform vec2 scale, size;
        uniform bool terrain;
        uniform float t;
        // A scan stores the exact intensity in RG (little endian) and
        // the rain-to-snow colour weight at this terrain pixel in B.
        vec4 tint(vec4 data,float phase){
            vec2 code=floor(data.rg*255.+0.5);
            // Sample strictly inside this rate's rain/snow pair.
            // Below 0.05 mm/h only a confirmed light snow patch may
            // remain visible, including when advected across a warm slope.
            if(code.y<0.5&&code.x<4.5)phase=step(0.85,phase);
            code.x=2.*code.x+phase;
            return texture2D(palette,(code+0.5)/vec2(512.,20.));
        }
        vec4 advect(sampler2D scan,vec2 at){
            vec4 ground=texture2D(scan,uv);
            // Only the echo moves. Even on a dry slope use the phase
            // under the destination, never the moving source pixel.
            float phase=ground.b;
            if(all(equal(at,uv)))return tint(ground,phase);
            // Hardware filtering would mix the two bytes of different
            // rates. Look up colours first, then interpolate in premultiplied RGBA.
            vec2 p=at*size-0.5, w=fract(p), base=(floor(p)+0.5)/size;
            vec2 h=1./size;
            vec4 a=tint(texture2D(scan,base),phase);
            vec4 b=tint(texture2D(scan,base+vec2(h.x,0.)),phase);
            vec4 c=tint(texture2D(scan,base+vec2(0.,h.y)),phase);
            vec4 d=tint(texture2D(scan,base+h),phase);
            return mix(mix(a,b,w.x),mix(c,d,w.x),w.y);
        }
        void main(){
            vec2 d=(texture2D(vectors,uv).rg*255.-128.)*scale;
            // Taper only in the outer margin, independently of time. A hard
            // switch back to uv when either lookup crossed the edge caused
            // the echo to jump twice in the course of a single interval.
            vec2 edge=min(uv,1.-uv)/max(abs(d),vec2(.000001));
            d*=min(1.,.98*min(edge.x,edge.y));
            vec2 a=uv-t*d, b=uv+(1.-t)*d;
            if(terrain)gl_FragColor=mix(advect(first,a),advect(second,b),t);
            else gl_FragColor=mix(texture2D(first,a),texture2D(second,b),t);
        }`);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Radar program unavailable');
    gl.useProgram(program);
    const xy=gl.getAttribLocation(program,'xy');
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    gl.enableVertexAttribArray(xy);gl.vertexAttribPointer(xy,2,gl.FLOAT,false,0,0);
    const uniform=n=>gl.getUniformLocation(program,n);
    const first=uniform('first'),second=uniform('second'),scale=uniform('scale'),time=uniform('t');
    const terrain=uniform('terrain'),size=uniform('size');
    gl.uniform1i(uniform('vectors'),3);
    gl.uniform1i(uniform('palette'),4);
    // A row of three-byte weather pixels may have any width.
    gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
    const slots=Array.from({length:5},(_,id)=>{
        gl.activeTexture(gl.TEXTURE0+id);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        // A sampler must be complete even when its branch is disabled.
        if(id===4)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
        return {id,image:null};
    });
    const layers=slots.slice(0,3);
    node.className='radar-keyframe radar-motion';node.style.visibility='hidden';
    node.setAttribute('aria-hidden','true');container.appendChild(node);
    // Keep storage across observations. Checking a new allocation is important
    // for the 2D fallback, but getError on every update can stall a pending draw.
    function writeTexture(slot,source,format,pixels){
        const {width,height}=source;
        if(!width||!height||pixels&&(!(pixels instanceof Uint8Array)||
            pixels.length!==width*height*(format===gl.RGB?3:4)))throw Error('Invalid radar texture');
        const allocate=slot.format!==format||slot.width!==width||slot.height!==height;
        gl.activeTexture(gl.TEXTURE0+slot.id);
        if(slot.format!==format){
            const filter=format===gl.RGB?gl.NEAREST:gl.LINEAR;
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);
        }
        if(pixels){
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
            if(allocate)gl.texImage2D(gl.TEXTURE_2D,0,format,width,height,0,format,gl.UNSIGNED_BYTE,pixels);
            else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,width,height,format,gl.UNSIGNED_BYTE,pixels);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
        }else if(allocate)gl.texImage2D(gl.TEXTURE_2D,0,format,format,gl.UNSIGNED_BYTE,source);
        else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,format,gl.UNSIGNED_BYTE,source);
        if(allocate){
            if(gl.getError()!==gl.NO_ERROR)throw Error('Radar upload failed');
            slot.format=format;slot.width=width;slot.height=height;
        }
    }
    function upload(frame,keep,other){
        const format=frame.weather?gl.RGB:gl.RGBA;
        const hit=layers.find(s=>s.image===frame.image&&s.format===format);
        if(hit)return hit;
        const slot=layers.find(s=>s.image!==keep?.image&&s.image!==other?.image);
        writeTexture(slot,frame.image,format,frame.weather);
        slot.image=frame.image;
        return slot;
    }
    let field=null,visible=false,paletteMode=null;
    function selectPalette(smooth){
        if(paletteMode===smooth)return;
        writeTexture(slots[4],{width:512,height:20},gl.RGBA,root.RadarColors.motionPalette(smooth));
        paletteMode=smooth;
    }
    function draw(a,b,t,flow,upcoming){
        if(gl.isContextLost())throw Error('Radar context lost');
        if(node.width!==a.image.width||node.height!==a.image.height){
            node.width=a.image.width;node.height=a.image.height;gl.viewport(0,0,node.width,node.height);
        }
        if(field!==flow||!visible){
            gl.uniform1i(terrain,a.weather?1:0);
            gl.uniform2f(size,node.width,node.height);
            if(a.weather)selectPalette(a.smoothPalette);
            gl.uniform1i(first,upload(a,b).id);gl.uniform1i(second,upload(b,a).id);
            writeTexture(slots[3],flow,gl.RGBA,flow.data);
            gl.uniform2f(scale,flow.scale/node.width,flow.scale/node.height);
            field=flow;
        }
        gl.uniform1f(time,t);gl.drawArrays(gl.TRIANGLES,0,3);
        if(!visible){node.style.visibility='visible';visible=true;}
        // Stage the next texture ahead of the boundary, off the first frame.
        if(t>.35&&upcoming)upload(upcoming,a,b);
    }
    function hide(){if(visible){node.style.visibility='hidden';visible=false;}}
    function clear(){
        hide();field=null;paletteMode=null;
        for(const slot of slots){
            gl.activeTexture(gl.TEXTURE0+slot.id);
            gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
            slot.image=null;slot.format=null;
        }
    }
    return {draw,hide,clear};
}
root.RadarFlow={create};
})(globalThis);
