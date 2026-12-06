/* Shared private recipe library UI for the editor and community. */
window.RecipeLibrary = (() => {
  let options, list, edit, source, host, page=1, search='', generation=0, session='', editing=null, opener=null, sourceSaving=false, editSaving=false, previewingName='';
  const token=()=>localStorage.getItem('landscape:token')||localStorage.getItem('cd_token')||'';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const find=id=>document.getElementById(id);
  async function request(path, method='GET', body) {
    const identity=token();
    if(!identity)throw Error('请先登录，再使用常用配方。');
    const result=await options.request(path,method,body);
    if(identity!==token())throw Error('登录状态已改变，请重新打开常用配方。');
    return result;
  }
  function configure(value){options=value;session=token();}
  function setPreviewingRecipe(name){
    const next=String(name||'');
    if(next===previewingName)return;
    previewingName=next;
    if((list?.open||host)&&find('savedRecipeList'))load();
  }
  function previewEnded(){setPreviewingRecipe('');}
  function sessionChanged(){
    if(session===token())return;
    session=token();generation++;editing=null;
    list?.close();edit?.close();source?.close();
    restoreContent();
    if(list)find('savedRecipeList').replaceChildren();
    if(edit){edit.querySelector('form').reset();find('savedRecipeSource').textContent='';}
  }
  function requireLogin(){sessionChanged();if(token())return true;options.login();return false;}
  function mount(){
    if(list)return;
    list=document.createElement('dialog');list.id='savedRecipesDialog';list.className='saved-recipes-dialog';list.setAttribute('aria-labelledby','savedRecipesTitle');
    list.innerHTML=`<div class="saved-recipes-heading"><h2 id="savedRecipesTitle">常用配方</h2><button type="button" data-library-close aria-label="关闭常用配方">×</button></div><div id="savedLibraryContent"><p class="saved-recipes-hint">保存到当前账号，可在不同照片上预览使用；不包含照片。</p><form id="savedRecipeSearchForm"><label for="savedRecipeSearch">搜索名称或备注</label><div class="saved-recipes-search"><input id="savedRecipeSearch" type="search" maxlength="100"><button type="submit">搜索</button></div></form><p id="savedRecipeStatus" role="status"></p><button type="button" id="savedRecipeRetry" hidden>重新加载</button><div id="savedRecipeList"></div><nav class="saved-recipes-pagination" aria-label="常用配方分页"><button type="button" id="savedRecipePrev">上一页</button><span id="savedRecipePage"></span><button type="button" id="savedRecipeNext">下一页</button></nav></div>`;
    document.body.append(list);
    // 同一文档里只保留一个原图弹窗：清掉旧版本残留，避免叠出两个窗口
    document.querySelectorAll('#savedRecipeSourceDialog').forEach(node=>node.remove());
    source=document.createElement('dialog');source.id='savedRecipeSourceDialog';source.className='saved-recipes-source-dialog';source.setAttribute('aria-labelledby','savedRecipeSourceTitle');
    source.innerHTML=`<div class="saved-recipe-source-heading"><h2 id="savedRecipeSourceTitle">作品原图</h2><button type="button" data-source-close aria-label="关闭原图">×</button></div><div class="saved-recipe-source-body"><div class="saved-recipe-source-compare" id="savedRecipeSourceCompare" hidden><figure class="saved-recipe-source-card" id="savedRecipeSourceBeforeCard"><img id="savedRecipeSourceBefore" alt="调色前的原图"><figcaption>调色前</figcaption></figure><figure class="saved-recipe-source-card" id="savedRecipeSourceAfterCard" hidden><img id="savedRecipeSourceAfter" alt="调色后的效果"><figcaption>调色后</figcaption></figure></div><p class="saved-recipe-source-empty" id="savedRecipeSourceEmpty" hidden role="status"></p><p class="saved-recipe-source-caption" id="savedRecipeSourceCaption"></p></div>`;
    document.body.append(source);
    source.querySelector('[data-source-close]').onclick=()=>source.close();
    // 点原图窗口外也能关闭：同样只认“按下与松开都在窗外”的一次点击，避免从图片拖到外部时误关
    let sourceOutsideDown=false;
    const sourceOutside=event=>{const r=source.getBoundingClientRect();return event.target===source&&(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom);};
    source.addEventListener('pointerdown',event=>{sourceOutsideDown=sourceOutside(event);});
    source.addEventListener('click',event=>{const hit=sourceOutsideDown&&sourceOutside(event);sourceOutsideDown=false;if(hit)source.close();});
    list.querySelector('[data-library-close]').onclick=()=>list.close();
    list.onclose=()=>{if(!host){generation++;opener?.focus();}};
    // 点弹窗外关闭：只认“按下与松开都在弹窗外”的一次点击，避免从内容拖到外部时误关
    let outsideDown=false;
    const isOutside=event=>{const r=list.getBoundingClientRect();return event.target===list&&(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom);};
    list.addEventListener('pointerdown',event=>{outsideDown=isOutside(event);});
    list.addEventListener('click',event=>{const hit=outsideDown&&isOutside(event);outsideDown=false;if(hit)list.close();});
    list.addEventListener('pointercancel',()=>{outsideDown=false;});
    find('savedRecipeSearchForm').onsubmit=e=>{e.preventDefault();search=find('savedRecipeSearch').value.trim();page=1;load();};
    find('savedRecipePrev').onclick=()=>{page--;load();};find('savedRecipeNext').onclick=()=>{page++;load();};find('savedRecipeRetry').onclick=load;
    find('savedRecipeList').onclick=async e=>{
      const button=e.target.closest('button[data-saved-action]');if(!button)return;
      e.preventDefault();e.stopPropagation();
      const entry=button.closest('[data-saved-id]').recipe;
      if(button.dataset.savedAction==='cancel-preview'){
        options.cancelPreview?.();
        return;
      }
      if(button.dataset.savedAction==='preview'){
        // 只有真正开始预览时才进入“已预览”状态：由 app.js 的 beginPreview 回调 setPreviewingRecipe 设置。
        // 这里提前置位会让“没有照片→弹出选择照片→点关闭”之后仍显示为已预览。
        list.close();options.preview({...entry.recipe,name:entry.name,description:entry.note||entry.description,author:entry.author});
      }else if(button.dataset.savedAction==='source')openSource(entry);
      else if(button.dataset.savedAction==='edit')openEditor(entry);
      else if(confirm(`从常用配方移除「${entry.name}」？原作品和收藏不受影响。`)){
        button.disabled=true;
        try{await request('/me/saved-recipes/'+entry.id,'DELETE');await load();}catch(error){find('savedRecipeStatus').textContent=error.message;}finally{button.disabled=false;}
      }
    };
    edit=document.createElement('dialog');edit.id='savedRecipeEditDialog';edit.className='saved-recipes-dialog';edit.setAttribute('aria-labelledby','savedRecipeEditTitle');
    edit.innerHTML=`<form><h2 id="savedRecipeEditTitle">保存常用配方</h2><label for="savedRecipeName">配方名称</label><input id="savedRecipeName" maxlength="100" required><p id="savedRecipeSource" class="saved-recipes-hint"></p><label for="savedRecipeNote">我的备注</label><textarea id="savedRecipeNote" rows="4" maxlength="500" placeholder="例如：适合阴天山景，曝光可稍微降低"></textarea><button type="button" id="savedRecipeUseDescription" hidden>采用作者说明</button><button type="button" id="savedRecipeUseTags" hidden>采用作者标签</button><p id="savedRecipeEditStatus" role="alert"></p><div class="saved-recipes-actions"><button type="button" id="savedRecipeCancel">取消</button><button type="submit" id="savedRecipeSubmit">保存</button></div></form>`;
    document.body.append(edit);
    find('savedRecipeCancel').onclick=()=>edit.close();
    edit.oncancel=event=>{if(editSaving)event.preventDefault();};
    edit.onclose=()=>{editing=null;if(list.open)find('savedRecipeList').querySelector('details[open] summary, summary')?.focus();};
    find('savedRecipeUseDescription').onclick=()=>{find('savedRecipeNote').value=(editing.description||'').slice(0,500);};
    find('savedRecipeUseTags').onclick=()=>{find('savedRecipeNote').value=(editing.tags||[]).join('、').slice(0,500);};
    edit.querySelector('form').onsubmit=async e=>{
      e.preventDefault();const entry=editing;if(!entry)return;
      const button=find('savedRecipeSubmit');button.disabled=true;editSaving=true;find('savedRecipeCancel').disabled=true;
      try{
        const data={name:find('savedRecipeName').value.trim(),note:find('savedRecipeNote').value.trim()};
        await request('/me/saved-recipes'+(entry.id?'/'+entry.id:''),entry.id?'PATCH':'POST',entry.id?data:{...data,recipe:entry.recipe});
        if(editing!==entry)return;
        edit.close();options.notify('常用配方已保存');if(list.open||host)await load();
      }catch(error){if(editing===entry)find('savedRecipeEditStatus').textContent=error.message;}finally{button.disabled=false;editSaving=false;find('savedRecipeCancel').disabled=false;}
    };
  }
  function openEditor(entry){
    editing=entry;find('savedRecipeName').value=entry.name||'当前配方';find('savedRecipeNote').value=entry.note||'';
    find('savedRecipeSource').textContent=[entry.author?'作者：'+entry.author:'',entry.description].filter(Boolean).join(' · ');
    find('savedRecipeUseDescription').hidden=!entry.description;find('savedRecipeUseTags').hidden=!entry.tags?.length;
    find('savedRecipeEditStatus').textContent='';if(!edit.open)edit.showModal();find('savedRecipeName').focus();
  }
  function showEmptySource(message){
    find('savedRecipeSourceCompare').hidden=true;
    const empty=find('savedRecipeSourceEmpty');
    empty.textContent=message;empty.hidden=false;
  }
  async function openSource(entry){
    try{
      const data=await request('/me/saved-recipes/'+entry.id+'/source');
      const before=data.cover_before||'',after=data.cover_after||'';
      find('savedRecipeSourceCaption').textContent=[data.name,data.author?'作者：'+data.author:''].filter(Boolean).join(' · ');
      find('savedRecipeSourceEmpty').hidden=true;
      find('savedRecipeSourceCompare').hidden=false;
      const beforeCard=find('savedRecipeSourceBeforeCard'),afterCard=find('savedRecipeSourceAfterCard');
      beforeCard.hidden=true;afterCard.hidden=true;
      find('savedRecipeSourceBefore').removeAttribute('src');
      find('savedRecipeSourceAfter').removeAttribute('src');
      if(data.deleted){showEmptySource('原照片已删除，无法查看。');}
      else if(!before&&!after){showEmptySource('这份作品没有可显示的原图。');}
      else{
        const load=(id,url,card,isBefore)=>{
          if(!url){card.hidden=true;return;}
          const img=find(id);
          img.onerror=()=>{card.hidden=true;if(isBefore)showEmptySource('原照片已删除或已不可用。');};
          img.onload=()=>{card.hidden=false;};
          img.src=url;img.alt=(data.name||'作品')+(isBefore?' 的原图':' 调色后');
        };
        load('savedRecipeSourceBefore',before,beforeCard,true);
        load('savedRecipeSourceAfter',after,afterCard,false);
      }
      // 只保留一个原图窗口：关掉可能残留的同类弹窗，并保证每次都走 showModal（模态、居中、带遮罩）
      document.querySelectorAll('.saved-recipes-source-dialog').forEach(node=>{if(node!==source&&node.open)node.close();});
      if(source.parentElement!==document.body)document.body.append(source);
      if(source.open)source.close();
      source.showModal();
    }catch(error){options.notify(error.message);}
  }
  async function load(){
    const expanded=new Set([...find('savedRecipeList').querySelectorAll('details[open]')].map(entry=>entry.dataset.savedId));
    const version=++generation;find('savedRecipeStatus').textContent='正在加载…';find('savedRecipeRetry').hidden=true;find('savedRecipeList').replaceChildren();
    find('savedRecipePrev').disabled=true;find('savedRecipeNext').disabled=true;
    try{
      const data=await request('/me/saved-recipes?'+new URLSearchParams({page,search}));
      if(version!==generation)return;
      const pages=Math.max(1,Math.ceil(data.total/12));if(page>pages){page=pages;return load();}
      find('savedRecipeStatus').textContent=data.total?`${data.total} 份常用配方`:(search?'没有匹配的配方。':'还没有常用配方。可从社区作品中存取，也可保存当前照片的调色配方。');
      find('savedRecipePage').textContent=`${page} / ${pages}`;find('savedRecipePrev').disabled=page<=1;find('savedRecipeNext').disabled=page>=pages;
      const entries=[...(data.recipes||[])];
      if(previewingName){const index=entries.findIndex(entry=>entry.name===previewingName);if(index>0)entries.unshift(entries.splice(index,1)[0]);}
      for(const entry of entries){
        const article=document.createElement('details');article.className='saved-recipe-entry';article.dataset.savedId=entry.id;article.recipe=entry;article.open=expanded.has(String(entry.id));
        const steps=Array.isArray(entry.recipe?.steps)?entry.recipe.steps:[];
        const stepHtml=steps.map(step=>{const params=step?.params&&typeof step.params==='object'?step.params:{};const value=params.value!=null?`${Number(params.value)>0?'+':''}${params.value}`:(params.name!=null?params.name:JSON.stringify(params));return `<li><span>${esc(step?.type||'调整')}</span><span>${esc(value)}</span></li>`;}).join('');
        const note=String(entry.note||'').trim();
        const description=String(entry.description||'').trim();
        const tags=Array.isArray(entry.tags)?entry.tags:[];
        const isPreviewing=!!previewingName&&entry.name===previewingName;
        const summaryActions=isPreviewing
          ? '<button type="button" class="saved-recipe-cancel-preview" data-saved-action="cancel-preview">取消预览</button><button type="button" class="saved-recipe-quick-preview is-previewing" data-saved-action="preview" disabled aria-disabled="true">已预览</button>'
          : '<button type="button" class="saved-recipe-quick-preview" data-saved-action="preview">预览</button>';
        article.innerHTML=`<summary><strong>${esc(entry.name)}</strong><span class="saved-recipe-summary-actions">${summaryActions}<span class="saved-recipe-chevron" aria-hidden="true"></span></span></summary><div class="saved-recipe-body">${entry.author?`<p class="saved-recipes-hint">来自 ${esc(entry.author)}</p>`:''}<div class="saved-recipe-fields"><div class="saved-recipe-field"><span class="saved-recipe-field-label">配方描述</span><span class="saved-recipe-field-value">${esc(description||'暂无描述')}</span></div><div class="saved-recipe-field"><span class="saved-recipe-field-label">配方标签</span><span class="saved-recipe-field-value">${tags.length?tags.map(esc).join(' · '):'暂无标签'}</span></div>${note?`<div class="saved-recipe-field"><span class="saved-recipe-field-label">我的备注</span><span class="saved-recipe-field-value">${esc(note)}</span></div>`:''}</div>${stepHtml?`<details class="saved-recipe-formula"><summary><span>调色配方</span><span class="saved-recipe-formula-caret" aria-hidden="true"></span></summary><ul class="saved-recipe-steps">${stepHtml}</ul></details>`:''}<div class="saved-recipes-actions"><button type="button" data-saved-action="preview">在我的照片上预览</button><button type="button" data-saved-action="edit">编辑备注</button><button type="button" data-saved-action="remove">移除</button>${entry.source_recipe_id?'<button type="button" data-saved-action="source">查看原图</button>':''}</div></div>`;
        find('savedRecipeList').append(article);
      }
    }catch(error){if(version===generation){find('savedRecipeStatus').textContent=error.message;find('savedRecipeRetry').hidden=false;}}
  }
  function restoreContent(){if(host){list.append(find('savedLibraryContent'));host=null;}}
  function open(){if(!requireLogin())return;mount();restoreContent();opener=document.activeElement;page=1;search='';find('savedRecipeSearch').value='';list.showModal();load();}
  function showIn(container){if(!requireLogin())return;mount();restoreContent();host=container;host.append(find('savedLibraryContent'));page=1;search='';find('savedRecipeSearch').value='';load();}
  function closePanel(){generation++;if(host)restoreContent();}
  async function saveSource(id){
    if(!requireLogin()||sourceSaving)return;
    mount();
    sourceSaving=true;
    try{const result=await request('/me/saved-recipes','POST',{source_recipe_id:id});options.notify(result.already_saved?'这份配方已保存，可修改备注':'已存为常用配方');openEditor(result.saved_recipe);}catch(error){options.notify(error.message);}finally{sourceSaving=false;}
  }
  function saveCurrent(recipe,name){if(!requireLogin())return;mount();openEditor({recipe,name,note:''});}
  window.addEventListener('storage',sessionChanged);
  return {configure,sessionChanged,open,showIn,closePanel,saveSource,saveCurrent,setPreviewingRecipe,previewEnded};
})();
