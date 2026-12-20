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
        uniform sampler2D first, second, vectors;
        uniform vec2 scale;
        uniform float t;
        void main(){
            vec2 d=(texture2D(vectors,uv).rg*255.-128.)*scale;
            vec2 a=uv-t*d, b=uv+(1.-t)*d;
            if(min(min(a.x,a.y),min(b.x,b.y))<0. || max(max(a.x,a.y),max(b.x,b.y))>1.){
                a=uv; b=uv;
            }
            gl_FragColor=mix(texture2D(first,a),texture2D(second,b),t);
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
    gl.uniform1i(uniform('vectors'),3);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
    const slots=Array.from({length:4},(_,id)=>{
        gl.activeTexture(gl.TEXTURE0+id);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        return {id,image:null};
    });
    const layers=slots.slice(0,3);
    node.className='radar-keyframe radar-motion';node.style.visibility='hidden';
    node.setAttribute('aria-hidden','true');container.appendChild(node);
    function upload(frame,keep,other){
        const hit=layers.find(s=>s.image===frame.image);
        if(hit)return hit;
        const slot=layers.find(s=>s.image!==keep?.image&&s.image!==other?.image);
        gl.activeTexture(gl.TEXTURE0+slot.id);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,frame.image);
        if(gl.getError()!==gl.NO_ERROR)throw Error('Radar upload failed');
        slot.image=frame.image;
        return slot;
    }
    let field=null,visible=false;
    function draw(a,b,t,flow,upcoming){
        if(gl.isContextLost())throw Error('Radar context lost');
        if(node.width!==a.image.width||node.height!==a.image.height){
            node.width=a.image.width;node.height=a.image.height;gl.viewport(0,0,node.width,node.height);
        }
        if(field!==flow||!visible){
            gl.uniform1i(first,upload(a,b).id);gl.uniform1i(second,upload(b,a).id);
            gl.activeTexture(gl.TEXTURE3);
            gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,flow.width,flow.height,0,gl.RGBA,gl.UNSIGNED_BYTE,flow.data);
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
        hide();field=null;
        for(const slot of slots){
            gl.activeTexture(gl.TEXTURE0+slot.id);
            gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
            slot.image=null;
        }
    }
    return {draw,hide,clear};
}
root.RadarFlow={create};
})(globalThis);
