import clinic from './worker.mjs';
export default {fetch(request,env){return clinic.fetch(request,{...env,SITE_ORIGIN:new URL(request.url).origin});}};
