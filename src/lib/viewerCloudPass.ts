import * as T from 'three'

export function viewerCloudPass(pointCloud:T.Points){
 const points=new T.Scene()
 points.add(pointCloud)
 const target=new T.WebGLRenderTarget(1,1,{minFilter:T.NearestFilter,magFilter:T.NearestFilter})
 target.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType)
 const uniforms={
  source:{value:target.texture},depth:{value:target.depthTexture},texel:{value:new T.Vector2(1,1)},
  opacity:{value:1},shading:{value:.35},spread:{value:1.75},nearPlane:{value:1},farPlane:{value:100},perspective:{value:false},
 }
 const material=new T.ShaderMaterial({uniforms,transparent:true,depthTest:false,depthWrite:false,
  vertexShader:'varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.0,1.0);}',
  fragmentShader:`
    #include <packing>
    varying vec2 vUv;
    uniform sampler2D source,depth;
    uniform vec2 texel;
    uniform float opacity,shading,spread,nearPlane,farPlane;
    uniform bool perspective;
    float viewDepth(float z){
     return -(perspective?perspectiveDepthToViewZ(z,nearPlane,farPlane):orthographicDepthToViewZ(z,nearPlane,farPlane));
    }
    void main(){
     float d=texture2D(depth,vUv).x;
     if(d>=1.0)discard;
     vec4 ink=texture2D(source,vUv);
     float shade=1.0;
     if(shading>0.0){
      float z=max(0.001,viewDepth(d)),amount=0.0;
      for(int k=0;k<8;k++){
       float phi=float(k)*0.78539816;
       vec2 p=vUv+vec2(cos(phi),sin(phi))*texel*spread;
       float other=texture2D(depth,p).x;
       if(other<1.0)amount+=clamp((z-viewDepth(other))/z*120.0,0.0,1.0);
       else amount+=0.12;
      }
      shade=exp(-amount*shading*0.52);
     }
     gl_FragColor=vec4(ink.rgb*shade,opacity);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`})
 const plane=new T.PlaneGeometry(2,2),quad=new T.Mesh(plane,material),composition=new T.Scene()
 quad.frustumCulled=false;composition.add(quad)
 const screen=new T.Camera()
 return {
  resize(w:number,h:number){target.setSize(w,h);uniforms.texel.value.set(1/w,1/h)},
  settings(opacity:number,shading:number,spread:number){uniforms.opacity.value=opacity;uniforms.shading.value=shading;uniforms.spread.value=spread},
  render(renderer:T.WebGLRenderer,camera:T.OrthographicCamera|T.PerspectiveCamera,overlay:T.Scene){
   uniforms.nearPlane.value=camera.near;uniforms.farPlane.value=camera.far
   uniforms.perspective.value=camera instanceof T.PerspectiveCamera
   renderer.setRenderTarget(target);renderer.setClearColor(0,0);renderer.clear();renderer.render(points,camera)
   renderer.setRenderTarget(null);renderer.setClearColor('#081721',1);renderer.clear()
   renderer.render(composition,screen);renderer.clearDepth();renderer.render(overlay,camera)
  },
  dispose(){target.dispose();material.dispose();plane.dispose()},
 }
}
