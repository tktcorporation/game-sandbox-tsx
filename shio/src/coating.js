// Hand-held objects use local coordinates so the grain stays attached to
// each mesh as the camera moves and as the side cell slides out of the frame.
export function coating(m, grain) {
  m.customProgramCacheKey = () => 'harbor-coating-01'
  m.onBeforeCompile = (shader) => {
    shader.uniforms.oxide = { value: grain }
    shader.vertexShader =
      'varying vec3 localP; varying vec3 localN;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nlocalP=position; localN=normal;',
      )
    shader.fragmentShader =
      'uniform sampler2D oxide; varying vec3 localP; varying vec3 localN;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        vec2 uvCoat=vec2(localP.x+localP.z*.91,localP.y+localP.z*.33);
        vec3 grain=texture2D(oxide,uvCoat*vec2(1.85,2.44)).rgb;
        vec3 fleck=texture2D(oxide,uvCoat*vec2(2.18,23.71)).rgb;
        vec3 norm=abs(normalize(localN));
        float bevel=smoothstep(.01,.22,1.-max(max(norm.x,norm.y),norm.z));
        float chip=smoothstep(.6,.85,grain.r+.3*(grain.g-.5)+bevel*.26);
        float painted=smoothstep(.01,.14,diffuseColor.g);
        float scratches=smoothstep(.68,.95,fleck.r)*(1.-smoothstep(.42,.59,grain.r));
        diffuseColor.rgb*=.62+.44*grain.r+.23*grain.b+.14*fleck.r;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.335,.32,.282),(.13+.46*painted)*chip*(.13+bevel*.84));
        diffuseColor.rgb+=vec3(.114,.106,.084)*scratches*(.22+painted+bevel*.58);
        diffuseColor.rgb+=.102*bevel*(.3+.7*grain.b);
      `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
        float rim=pow(1.-max(dot(normal,normalize(vViewPosition)),0.),3.);
        outgoingLight+=vec3(.089,.133,.167)*rim*(.53+grain.r);
        #include <opaque_fragment>`,
        )
  }
}
