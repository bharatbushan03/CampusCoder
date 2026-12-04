// Runs before React hydrates. Bitdefender stamps bis_skin_checked.
// The editor browser stamps data-cursor-ref. Either one fails hydration.
export const blockInjectedAttrs = `(function(){
  var PERMANENT="bis_skin_checked";
  var UNTIL_HYDRATION="data-cursor-ref";
  if(window.__ccBlockInjected)return;
  window.__ccBlockInjected=1;
  var blockCursor=true;
  function blocked(name){
    return name===PERMANENT||(blockCursor&&name===UNTIL_HYDRATION);
  }
  var proto=Element.prototype;
  var setAttribute=proto.setAttribute;
  proto.setAttribute=function(name,value){
    if(blocked(name))return;
    return setAttribute.call(this,name,value);
  };
  var setAttributeNS=proto.setAttributeNS;
  proto.setAttributeNS=function(ns,name,value){
    if(blocked(name))return;
    return setAttributeNS.call(this,ns,name,value);
  };
  var setAttributeNode=proto.setAttributeNode;
  proto.setAttributeNode=function(attr){
    if(attr&&blocked(attr.name))return attr;
    return setAttributeNode.call(this,attr);
  };
  var toggleAttribute=proto.toggleAttribute;
  proto.toggleAttribute=function(name,force){
    if(blocked(name))return false;
    return toggleAttribute.call(this,name,force);
  };
  function strip(node){
    if(!node||node.nodeType!==1)return;
    if(node.hasAttribute(PERMANENT))node.removeAttribute(PERMANENT);
    if(blockCursor&&node.hasAttribute(UNTIL_HYDRATION))node.removeAttribute(UNTIL_HYDRATION);
    var selector="["+PERMANENT+"]"+(blockCursor?",["+UNTIL_HYDRATION+"]":"");
    var nested=node.querySelectorAll(selector);
    for(var i=0;i<nested.length;i++){
      nested[i].removeAttribute(PERMANENT);
      if(blockCursor)nested[i].removeAttribute(UNTIL_HYDRATION);
    }
  }
  var observer=new MutationObserver(function(mutations){
    for(var i=0;i<mutations.length;i++){
      var mutation=mutations[i];
      if(mutation.type==="attributes")strip(mutation.target);
      else for(var j=0;j<mutation.addedNodes.length;j++)strip(mutation.addedNodes[j]);
    }
  });
  function watch(){
    observer.observe(document.documentElement,{
      subtree:true,
      childList:true,
      attributes:true,
      attributeFilter:[PERMANENT,UNTIL_HYDRATION]
    });
    strip(document.documentElement);
  }
  if(document.documentElement)watch();
  else document.addEventListener("DOMContentLoaded",watch);
  window.__ccReleaseInjectedAttrs=function(){
    blockCursor=false;
    observer.disconnect();
  };
})();`;
