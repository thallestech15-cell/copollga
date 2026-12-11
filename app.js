import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import {SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY} from './config.js';
import { historico2026View } from './historico-2026-view.js';
import { HISTORICO_2026 } from './historico-2026.js';

const $ = (s) => document.querySelector(s);
const htmlEscape = value => String(value ?? '').replace(/[&<>"']/g, ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const fmt = value => value ? new Date(value+'T12:00:00').toLocaleDateString('pt-BR') : '';
const stageNames = {'grupos':'Fase de grupos','playoff':'Playoffs','semi':'Semifinais','final':'Final','terceiro':'3º lugar','louca':'Copa-Louça'};
const stageOrder = ['grupos','playoff','semi','terceiro','final','louca'];
const logo = './assets/copollga-app-icon-192.png';
const storageTournament = 'copollga6:selectedTournament';
const storageMobileExtraLarge = 'copollga6:mobileExtraLarge';
let mobileExtraLarge = localStorage.getItem(storageMobileExtraLarge)==='true';
document.documentElement.classList.toggle('copollga-mobile-extra-large',mobileExtraLarge);
const configured = /^https:\/\/[^ ]+\.supabase\.co\/?$/.test(SUPABASE_URL) && SUPABASE_PUBLISHABLE_KEY.length > 24 && !SUPABASE_PUBLISHABLE_KEY.includes('COLE_AQUI');
const sb = configured ? createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}) : null;
let currentUser = null, page = 'home', selectedTournament = localStorage.getItem(storageTournament) || null;
let data={profiles:[],clubs:[],players:[],tournaments:[],tournament_entries:[],matches:[],match_goals:[],transfer_offers:[],group_standings:[]};
let busy=false, timer=null, notifications='', mobileMenuOpen=false;
let coachEmailStatus={};
let accessState='unknown',accessRequests=[];
let archive2026Tab='resumo';
let recoveryMode = new URLSearchParams(window.location.hash.slice(1)).get('type')==='recovery' || new URLSearchParams(window.location.search).get('type')==='recovery';
const authCallbackError = new URLSearchParams(window.location.hash.slice(1)).get('error_description') || new URLSearchParams(window.location.search).get('error_description');
let selectedClub='all', playerSearch='', offerFrom='', offerTo='', goalClub='', offerStatusFilter='all', statsMode='official', historyMode='official', historyClubId='', recordsMode='official', championsMode='official', coachPanelClubId='', coachPanelMode='official', compareMode='official', compareClubA='', compareClubB='', rivalryMode='official', agendaMode='official', agendaClubId='all', agendaStatus='pending';

function inform(message,kind='ok') {
 notifications=message;
 const region=$('#toast');
 if(region){region.textContent=message;region.className='toast visible '+kind;}
}
function club(id){return data.clubs.find(x=>x.id===id) || {id,name:'Clube indisponível',abbr:'—'};}
function person(id){return data.profiles.find(x=>x.id===id) || {display_name:'Sem técnico'};}
function player(id){return data.players.find(x=>x.id===id) || {name:'Jogador indisponível'};}
function tournament(){return data.tournaments.find(x=>x.id===selectedTournament) || data.tournaments.find(x=>!x.is_test&&x.status!=='concluido') || data.tournaments.find(x=>!x.is_test) || data.tournaments[0] || null;}
function modeLabel(t){return t?.is_test?'🧪 TESTE':'🏆 OFICIAL';}
function isAdmin(){return !!(currentUser && data.profiles.some(p=>p.id===currentUser.id && p.is_admin));}
function activeClubs(){return data.clubs.filter(c=>c.is_active!==false);}
function activePlayers(){return data.players.filter(p=>p.is_active!==false);}
function goalPlayersFor(matchId,clubId){
 const recorded=new Set(data.match_goals.filter(g=>g.match_id===matchId&&g.club_id===clubId).map(g=>g.player_id));
 return data.players.filter(p=>(p.is_active!==false&&p.club_id===clubId)||recorded.has(p.id));
}
function activeOfferPlayers(o){
 return !!o&&activePlayers().some(p=>p.id===o.player_id&&p.club_id===o.from_club_id)&&(!o.swap_player_id||activePlayers().some(p=>p.id===o.swap_player_id&&p.club_id===o.to_club_id));
}
function myClubs(){return activeClubs().filter(c=>c.coach_id===currentUser?.id);}
function canSendOffer(){return isAdmin() || myClubs().length>0;}
function winner(m){if(m?.status!=='finalizada')return null;if(m.home_goals>m.away_goals)return m.home_club_id;if(m.away_goals>m.home_goals)return m.away_club_id;if(m.home_pen!=null&&m.away_pen!=null&&m.home_pen!==m.away_pen)return m.home_pen>m.away_pen?m.home_club_id:m.away_club_id;return null;}
function loser(m){const w=winner(m);return w?(w===m.home_club_id?m.away_club_id:m.home_club_id):null;}
function crest(id,size='') {
 const c=club(id);
 if(!c.crest_file)return `<span class="crest ${size}"><span class="crest-fallback" style="display:grid;background:${/^#[0-9a-f]{6}$/i.test(c.color||'')?c.color:'#334155'};color:#fff">${htmlEscape((c.abbr||c.name).slice(0,3))}</span></span>`;
 return `<span class="crest ${size}"><img loading="lazy" alt="Escudo ilustrativo ${htmlEscape(c.name)}" src="./assets/${htmlEscape(c.crest_file || '')}" onerror="this.style.display='none';this.nextElementSibling.style.display='grid'"/><span class="crest-fallback" style="display:none">${htmlEscape((c.abbr||c.name).slice(0,2))}</span></span>`;
}
function team(id,small=false){return `<span class="team ${small?'small-team':''}">${crest(id,small?'tiny':'')}<span>${htmlEscape(club(id).name)}</span></span>`;}
function alertHtml(){return '<div id="toast" class="toast" role="status" aria-live="polite"></div>';}
const appRoot=()=>$('#root');
const navigationGroups=[
 {title:'Principal',items:[['home','house','Início'],['coachPanel','coach','Meu clube'],['notices','bell','Avisos']]},
 {title:'Campeonatos',items:[['tournaments','calendar-days','Campeonatos'],['specialCup','trophy','Encerramento 2026'],['agenda','calendar-days','Agenda'],['matches','swords','Partidas'],['standings','list-ordered','Classificação'],['scorers','goal','Artilharia'],['champions','trophy','Campeões'],['hallOfFame','trophy','Hall da Fama'],['trophyGallery','trophy','Galeria de Troféus'],['awards','trophy','COPOLLGA Awards'],['ranking','trophy','Ranking Geral']]},
 {title:'Clubes e mercado',items:[['clubs','shield','Clubes e elencos'],['playerCompare','compare','Comparar jogadores'],['playerScouting','stats','Central de análise'],['offers','arrow-left-right','Transferências'],['transferHistory','calendar-days','Histórico de transferências']]},
 {title:'Estatísticas',items:[['stats','stats','Estatísticas'],['archive2026','trophy','Histórico 2026'],['compare','compare','Comparar clubes'],['rivalries','compare','Rivalidades'],['records','trophy','Recordes']]},
 {title:'Informações',items:[['rules','rules','Regulamento'],['admin','settings','Administração']]}
];
const navigationIcons={house:'⌂',coach:'👤',bell:'🔔','calendar-days':'▤',swords:'⚔',rules:'📜',stats:'📊',compare:'⚔️','list-ordered':'☷',goal:'⚽',shield:'⬡','arrow-left-right':'⇄',trophy:'🏆',settings:'⚙'};
function navigationHtml(){
 return navigationGroups.map(group=>{
  const links=group.items.filter(([key])=>key!=='admin'||isAdmin());
  if(!links.length)return '';
  return `<div class="nav-group" role="group" aria-label="${htmlEscape(group.title)}"><span class="nav-section-title">${htmlEscape(group.title)}</span>${links.map(([key,sym,label])=>`<button type="button" class="nav-button ${page===key?'active':''}" data-action="nav" data-page="${key}"><span class="nav-icon">${navigationIcons[sym]}</span>${label}${key==='notices'&&actionableNotices()?` <span class='pill'>${actionableNotices()}</span>`:''}</button>`).join('')}</div>`;
 }).join('');
}
function appShell(content){return `<div class="layout">
<aside class="sidebar"><div class="brand"><img src="${logo}" alt="Emblema oficial original da COPOLLGA"/><div><strong>COPOLLGA</strong><small>LIGA PES 2011</small></div></div>
<div class="nav-caption">MENU DA LIGA</div><button type="button" class="mobile-nav-toggle" data-action="mobileMenu" aria-controls="mobileNav" aria-expanded="${mobileMenuOpen}">☰ Menu da liga <span aria-hidden="true">${mobileMenuOpen?"▴":"▾"}</span></button><button type="button" class="mobile-readability-toggle" data-action="mobileTextSize" aria-pressed="${mobileExtraLarge}">${mobileExtraLarge?'A− Tamanho ampliado ativado':'A+ Aumentar mais a interface'}</button><nav id="mobileNav" class="nav ${mobileMenuOpen?'mobile-open':''}">
${navigationHtml()}
</nav><div class="side-footer"><span class="live-dot"></span> <strong>Base compartilhada</strong><p>Dados sincronizados pelo Supabase. Conexão obrigatória.</p><button class="button ghost block" data-action="refresh">↻ Atualizar agora</button></div></aside>
<div class="main"><header class="topbar"><div class="top-title"><span class="eyebrow">COPOLLGA ONLINE</span><strong>${htmlEscape(({'home':'Painel da liga','coachPanel':'Painel do Técnico','notices':'Central de avisos','tournaments':'Campeonatos','specialCup':'Encerramento 2026','agenda':'Agenda de jogos','matches':'Jogos e resultados','standings':'Classificação','scorers':'Artilharia','clubs':'Clubes e elencos','playerCompare':'Comparar jogadores','playerScouting':'Central de análise','offers':'Mercado de transferências','transferHistory':'Histórico de transferências','rules':'Regulamento Oficial','stats':'Estatísticas dos clubes','archive2026':'Histórico de 2026','compare':'Comparativo entre clubes','rivalries':'Rivalidades da COPOLLGA','records':'Recordes da COPOLLGA','champions':'Mural de Campeões','hallOfFame':'Hall da Fama COPOLLGA','trophyGallery':'Galeria de Troféus','awards':'COPOLLGA Awards','history':'Histórico do clube','ranking':'Pontuação histórica','admin':'Administração'})[page])}</strong></div><div class="profile"><button type="button" class="button small" data-action="nav" data-page="notices" aria-label="Abrir avisos da COPOLLGA" title="Abrir central de avisos">🔔 <span class="pill">${actionableNotices()}</span></button><span class="user-nick">${htmlEscape(person(currentUser.id).display_name)}</span><span class="profile-role">${isAdmin()?'Administrador':myClubs().length?'Técnico':'Acompanhamento'}</span><button class="button small" data-action="logout">Sair</button></div></header>
<main class="content">${content}</main><footer class="footer">COPOLLGA 6.0 • Liga online • Testes separados do ranking oficial • Elencos sujeitos a conferência</footer></div></div><div id="modalHost"></div>${alertHtml()}`;}
function sectionTitle(title,sub='',tools=''){return `<div class="section-head"><div><h1>${htmlEscape(title)}</h1>${sub?`<p>${htmlEscape(sub)}</p>`:''}</div>${tools?`<div class="head-tools">${tools}</div>`:''}</div>`;}
function selectedTourneyPicker(){const t=tournament();return `<label class="select-label">Campeonato <select id="tournamentPicker" data-action="changeTournament">${data.tournaments.map(x=>`<option value="${x.id}" ${t?.id===x.id?'selected':''}>${htmlEscape(x.name)} • ${x.is_test?'TESTE':'OFICIAL'} • ${fmt(x.event_date)}</option>`).join('')}</select></label>`;}
function badge(s){return `<span class="pill ${s==='concluido'?'done':''}">${htmlEscape(s)}</span>`;}
function statsTiles(tiles){return `<div class="kpi-grid">${tiles.map(([num,label])=>`<article class="kpi"><strong>${htmlEscape(num)}</strong><span>${htmlEscape(label)}</span></article>`).join('')}</div>`;}
function notice(s){return `<div class="note">${s}</div>`;}
function recentGames(limit=6){return data.matches.filter(m=>m.tournament_id===tournament()?.id).sort((a,b)=>(a.status==='finalizada'?1:0)-(b.status==='finalizada'?1:0)||a.round_no-b.round_no).slice(0,limit).map(matchCard).join('')||notice('Nenhuma partida cadastrada ainda.');}
function transferNotices(){
 if(!currentUser)return [];
 const mine=new Set(myClubs().map(c=>c.id)),admin=isAdmin(),list=[];
 for(const o of data.transfer_offers.filter(x=>!x.is_test)){
  const source=club(o.from_club_id).name,destination=club(o.to_club_id).name,athlete=player(o.player_id).name;
  let title='',description='',urgent=false;
  if(admin&&o.status==='aceita'){
   title='Homologação pendente';description=`${athlete}: ${source} → ${destination}. Proposta aceita e aguardando decisão administrativa.`;urgent=true;
  }else if(mine.has(o.to_club_id)&&o.status==='pendente'){
   title='Proposta recebida';description=`${source} enviou uma proposta envolvendo ${athlete} para ${destination}. Aceite ou recuse no mercado.`;urgent=true;
  }else if(o.created_by===currentUser.id){
   if(o.status==='pendente'){title='Proposta enviada';description=`${athlete}: ${source} → ${destination}. Aguardando resposta.`;}
   else if(o.status==='aceita'){title='Proposta aceita';description=`${athlete}: ${source} → ${destination}. Aguardando homologação da administração.`;}
   else if(o.status==='recusada'){title='Proposta recusada';description=`${athlete}: ${source} → ${destination}. A negociação não foi aceita.`;}
   else if(o.status==='homologada'){title='Transferência homologada';description=`${athlete}: ${source} → ${destination}. Movimentação confirmada.`;}
  }else if(mine.has(o.to_club_id)&&o.status==='homologada'){
   title='Transferência concluída';description=`${athlete}: ${source} → ${destination}. Transferência homologada.`;
  }else if(admin&&o.status==='pendente'){
   title='Negociação em andamento';description=`${athlete}: ${source} → ${destination}. Aguardando resposta do clube destinatário.`;
  }else if(admin&&o.status==='homologada'){
   title='Transferência concluída';description=`${athlete}: ${source} → ${destination}. Transferência homologada.`;
  }else if(admin&&o.status==='recusada'){
   title='Proposta recusada';description=`${athlete}: ${source} → ${destination}. Negociação encerrada.`;
  }
  if(title)list.push({id:o.id,status:o.status,title,description,urgent,at:o.updated_at||o.created_at});
 }
 return list.sort((a,b)=>Number(b.urgent)-Number(a.urgent)||String(b.at||'').localeCompare(String(a.at||'')));
}
function actionableNotices(){return transferNotices().filter(n=>n.urgent).length;}
function noticeRow(n){
 const when=n.at?new Date(n.at).toLocaleDateString('pt-BR'):'';
 return `<div class='offer-row'><div><strong>${n.urgent?'🔔 ':'📋 '}${htmlEscape(n.title)}</strong><small>${htmlEscape(n.description)}</small><small>${htmlEscape(when)}</small></div><div class='button-row'>${n.urgent?`<span class='pill'>Ação necessária</span>`:''}<button type='button' class='button xsmall' data-action='openNotice' data-status='${n.status}'>Ver negociação</button></div></div>`;
}
function noticesPreview(){
 const notices=transferNotices(),pending=notices.filter(x=>x.urgent).length;
 return `<section class='panel'><header class='panel-head'><h3>🔔 Avisos da COPOLLGA ${pending?'(' + pending + ' precisam de atenção)':''}</h3><button class='link-button' data-action='nav' data-page='notices'>Ver todos</button></header><div class='stack-list'>${notices.slice(0,3).map(noticeRow).join('')||notice('Nenhum aviso de transferência para sua conta no momento.')}</div></section>`;
}
function noticesView(){
 const notices=transferNotices(),pending=notices.filter(x=>x.urgent).length;
 return `${sectionTitle('Avisos da COPOLLGA','Propostas recebidas, movimentações e homologações relacionadas à sua conta.')}${statsTiles([[pending,'Precisam de atenção'],[notices.length,'Avisos de negociações']])}<section class='panel'><header class='panel-head'><h3>Central de avisos</h3><span class='muted small'>Sincronização automática durante o uso do site</span></header><div class='stack-list'>${notices.map(noticeRow).join('')||notice('Tudo em dia! Nenhum aviso relacionado à sua conta.')}</div></section><p class='muted small'>Os avisos são gerados a partir das transferências registradas. Não enviam mensagens para o celular ou e-mail e não são marcados como lidos.</p>`;
}
function coachPanelView(){
 const admin=isAdmin(),allowed=admin?activeClubs():myClubs();
 if(!allowed.length)return `${sectionTitle('Painel do Técnico','Seu espaço para acompanhar clube, elenco, jogos e negociações.')}${notice('Você ainda não possui um clube atribuído. Solicite ao administrador da COPOLLGA a vinculação de seu perfil a uma equipe.')}`;
 if(!allowed.some(c=>c.id===coachPanelClubId))coachPanelClubId=allowed[0].id;
 const c=club(coachPanelClubId),playerList=activePlayers().filter(p=>p.club_id===c.id).sort((a,b)=>a.name.localeCompare(b.name));
 const competitions=data.tournaments.filter(t=>coachPanelMode==='all'||(coachPanelMode==='test'?t.is_test:!t.is_test));
 const tournamentIds=new Set(competitions.map(t=>t.id));
 const tournamentLookup=new Map(data.tournaments.map(t=>[t.id,t]));
 const games=data.matches.filter(m=>tournamentIds.has(m.tournament_id)&&(m.home_club_id===c.id||m.away_club_id===c.id));
 const finalized=games.filter(m=>m.status==='finalizada'&&m.home_goals!=null&&m.away_goals!=null),scheduled=games.filter(m=>m.status==='agendada');
 const wins=finalized.filter(m=>{const h=m.home_club_id===c.id;return h?Number(m.home_goals)>Number(m.away_goals):Number(m.away_goals)>Number(m.home_goals);}).length;
 const draws=finalized.filter(m=>Number(m.home_goals)===Number(m.away_goals)).length;
 const defeats=finalized.length-wins-draws;
 const goalsFor=finalized.reduce((total,m)=>total+Number(m.home_club_id===c.id?m.home_goals:m.away_goals),0);
 const goalsAgainst=finalized.reduce((total,m)=>total+Number(m.home_club_id===c.id?m.away_goals:m.home_goals),0);
 const goalDifference=goalsFor-goalsAgainst;
 const points=3*wins+draws;
 const rate=finalized.length?Math.round(100*points/(3*finalized.length)):null;
 const resultForClub=m=>{const forClub=Number(m.home_club_id===c.id?m.home_goals:m.away_goals),against=Number(m.home_club_id===c.id?m.away_goals:m.home_goals);return forClub>against?'V':forClub<against?'D':'E';};
 const stagePosition=m=>Math.max(0,stageOrder.indexOf(m.stage));
 const offers=data.transfer_offers.filter(o=>!o.is_test&&(o.from_club_id===c.id||o.to_club_id===c.id)).slice().sort((a,b)=>String(b.updated_at||b.created_at||'').localeCompare(String(a.updated_at||a.created_at||'')));
 const pendingIncoming=offers.filter(o=>o.to_club_id===c.id&&o.status==='pendente').length;
 const sentPending=offers.filter(o=>o.from_club_id===c.id&&o.status==='pendente').length;
 const awaitingApproval=offers.filter(o=>(o.to_club_id===c.id||o.from_club_id===c.id)&&o.status==='aceita').length;
 const clubPicker=allowed.length>1?`<label class='select-label'>${admin?'Clube (pré-visualização)':'Meu clube'} <select id='coachPanelClubSelect'>${allowed.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(x=>`<option value='${x.id}' ${x.id===c.id?'selected':''}>${htmlEscape(x.name)}</option>`).join('')}</select></label>`:'';
 const modeButtons=[['official','🏆 Oficiais'],['test','🧪 Testes'],['all','Todas']].map(([mode,label])=>`<button type='button' class='button xsmall ${coachPanelMode===mode?'gold':''}' data-action='coachPanelMode' data-mode='${mode}' aria-pressed='${coachPanelMode===mode}'>${label}</button>`).join('');
 const upcoming=scheduled.slice().sort((a,b)=>String(tournamentLookup.get(a.tournament_id)?.event_date||'').localeCompare(String(tournamentLookup.get(b.tournament_id)?.event_date||''))||stagePosition(a)-stagePosition(b)||Number(a.round_no||0)-Number(b.round_no||0)).slice(0,5);
 const recent=finalized.slice().sort((a,b)=>String(tournamentLookup.get(b.tournament_id)?.event_date||'').localeCompare(String(tournamentLookup.get(a.tournament_id)?.event_date||''))||stagePosition(b)-stagePosition(a)||Number(b.round_no||0)-Number(a.round_no||0)||String(b.created_at||'').localeCompare(String(a.created_at||''))).slice(0,5);
 const nextMatch=upcoming[0]||null;
 const nextOpponent=nextMatch?club(nextMatch.home_club_id===c.id?nextMatch.away_club_id:nextMatch.home_club_id):null;
 const currentForm=recent.map(m=>{const result=resultForClub(m),opponent=club(m.home_club_id===c.id?m.away_club_id:m.home_club_id);return `<div class='coach-form-game' title='${htmlEscape(result==='V'?'Vitória':result==='D'?'Derrota':'Empate')} contra ${htmlEscape(opponent.name)}'><strong class='coach-form-result ${result==='V'?'win':result==='D'?'loss':'draw'}'>${result}</strong><small>${htmlEscape(opponent.name)}</small></div>`;}).join('');
 const nextGameHtml=nextMatch?`<div class='coach-next'><p class='muted small'>Próximo confronto cadastrado</p><div class='coach-next-team'>${crest(nextOpponent.id,'tiny')}<strong>${htmlEscape(nextOpponent.name)}</strong></div><p class='muted small'>${htmlEscape(tournamentLookup.get(nextMatch.tournament_id)?.name||'Campeonato')} • ${htmlEscape(stageNames[nextMatch.stage]||nextMatch.stage)}</p><p class='muted small'>Sem horário definido</p></div>`:notice('Nenhuma partida a disputar para este clube no filtro selecionado.');
 const formNote=recent.length?'Do mais recente para o mais antigo • V = vitória, E = empate, D = derrota':'Nenhum resultado registrado neste filtro.';
 const gameRow=m=>`<div class='offer-row'><div><strong>${htmlEscape(club(m.home_club_id).name)} ${m.status==='finalizada'?m.home_goals:'—'} × ${m.status==='finalizada'?m.away_goals:'—'} ${htmlEscape(club(m.away_club_id).name)}</strong><small>${htmlEscape(tournamentLookup.get(m.tournament_id)?.name||'Campeonato')} • ${htmlEscape(stageNames[m.stage]||m.stage)} • ${modeLabel(tournamentLookup.get(m.tournament_id))}</small></div><span class='pill'>${m.status==='finalizada'?'Finalizada':'Agendada'}</span></div>`;
 const proposalRow=o=>`<div class='offer-row'><div><strong>${htmlEscape(player(o.player_id).name)} ${o.swap_player_id?'⇄ '+htmlEscape(player(o.swap_player_id).name):'→ transferência'}</strong><small>${htmlEscape(club(o.from_club_id).name)} → ${htmlEscape(club(o.to_club_id).name)} • ${o.from_club_id===c.id?'Enviada':'Recebida'}</small></div>${badge(o.status)}</div>`;
 return `${sectionTitle('Painel do Técnico','Resumo do clube, jogadores, partidas e movimentações do mercado em um único lugar.')}
 ${admin?notice('Modo de pré-visualização da administração: a seleção abaixo permite consultar qualquer clube, mas não vincula sua conta nem altera permissões.'):''}
 <section class='panel'><div class='panel-body'><div class='button-row' style='margin-top:0'>${clubPicker}${crest(c.id,'large')}<div><strong>${htmlEscape(c.name)}</strong><p class='muted small'>${c.coach_id?'Técnico: '+htmlEscape(person(c.coach_id).display_name):'Sem técnico atribuído'}</p></div></div><div class='button-row' style='margin-top:15px'><button type='button' class='button' data-action='coachPanelRoster'>Ver elenco completo</button><button type='button' class='button' data-action='coachPanelHistory'>Ver histórico</button><button type='button' class='button gold' data-action='nav' data-page='offers'>Mercado de transferências</button></div></div></section>
 <div class='button-row' role='group' aria-label='Filtrar partidas do clube' style='margin:0 0 14px'>${modeButtons}</div>
 ${statsTiles([[playerList.length,'Jogadores no elenco'],[finalized.length,'Partidas finalizadas'],[wins,'Vitórias'],[draws,'Empates'],[defeats,'Derrotas'],[goalsFor,'Gols marcados'],[goalsAgainst,'Gols sofridos'],[goalDifference,'Saldo de gols'],[rate===null?'—':rate+'%','Aproveitamento'],[scheduled.length,'A disputar'],[pendingIncoming,'Propostas recebidas pendentes'],[awaitingApproval,'Aguardando homologação']])}
 <section class='panel'><header class='panel-head'><h3>📈 Desempenho recente</h3><button type='button' class='link-button' data-action='coachPanelAgenda'>Abrir agenda</button></header><div class='panel-body'><div class='coach-performance-grid'><div><h3>🔥 Últimos cinco jogos</h3><div class='coach-form'>${currentForm||notice('Sem resultados para exibir.')}</div><p class='muted small'>${htmlEscape(formNote)}</p></div><div><h3>📅 Próximo adversário</h3>${nextGameHtml}</div></div></div></section>
 <div class='two-columns'><section class='panel'><header class='panel-head'><h3>Próximas partidas</h3><button type='button' class='link-button' data-action='nav' data-page='matches'>Ver partidas</button></header><div class='stack-list'>${upcoming.map(gameRow).join('')||notice('Nenhuma partida agendada neste filtro.')}</div></section>
 <section class='panel'><header class='panel-head'><h3>Últimos resultados</h3><button type='button' class='link-button' data-action='coachPanelHistory'>Ver histórico</button></header><div class='stack-list'>${recent.map(gameRow).join('')||notice('Nenhuma partida finalizada neste filtro.')}</div></section></div>
 <div class='two-columns'><section class='panel'><header class='panel-head'><h3>Elenco do clube</h3><button type='button' class='link-button' data-action='coachPanelRoster'>Ver todos</button></header><div class='stack-list'>${playerList.slice(0,7).map(p=>`<div class='offer-row'><div>${playerProfileLink(p)}<small>${htmlEscape(p.position||'Posição não informada')}</small></div><span class='pill'>${p.overall??'—'}</span></div>`).join('')||notice('Nenhum jogador cadastrado neste elenco.')}</div></section>
 <section class='panel'><header class='panel-head'><h3>Negociações do clube</h3><button type='button' class='link-button' data-action='nav' data-page='offers'>Abrir mercado</button></header><div class='panel-body'><p class='muted small'>${pendingIncoming} recebida(s) aguardando resposta • ${sentPending} enviada(s) aguardando resposta • ${awaitingApproval} aceita(s) aguardando homologação.</p></div><div class='stack-list'>${offers.slice(0,5).map(proposalRow).join('')||notice('Nenhuma negociação oficial envolvendo este clube.')}</div></section></div>
 <p class='muted small'>Os filtros Oficiais/Testes/Todas afetam somente as partidas e os resultados. Elenco e negociações exibem o estado atual da liga e as propostas oficiais. Este painel é apenas para consulta; decisões sobre transferências continuam no Mercado e exigem as permissões apropriadas.</p>`;
}
function homeView(){
 const t=tournament(), ms=data.matches.filter(m=>m.tournament_id===t?.id);
 const upcoming=ms.filter(m=>m.status==='agendada').length;
 return `${sectionTitle('Bem-vindo à COPOLLGA','Sua liga PES 2011: campeonatos, resultados, elencos e mercado compartilhados.',isAdmin()?'<button class="button gold" data-action="nav" data-page="tournaments">+ Criar campeonato</button>':'')}
 <section class="hero"><div class="hero-copy"><span class="eyebrow">A CASA DOS CAMPEÕES</span><h2>O FUTEBOL<br/><em>É NOSSO.</em></h2><p>Uma liga, dez clubes e uma disputa que vai além dos gramados. Acompanhe tudo pelo celular.</p><div class="hero-actions"><button class="button gold" data-action="nav" data-page="matches">Ver partidas</button><button class="button" data-action="nav" data-page="ranking">Ranking geral</button></div></div><div class="hero-logo"><img src="${logo}" alt="Emblema original COPOLLGA, sem modificações"/></div></section>
 ${statsTiles([[activeClubs().length,'Clubes'],[activePlayers().length,'Jogadores ativos'],[data.tournaments.filter(t=>!t.is_test).length,'Campeonatos oficiais'],[upcoming,'Próximos jogos']])}
 ${noticesPreview()}
 <div class='button-row' style='margin:0 0 18px'><button type='button' class='button gold' data-action='nav' data-page='coachPanel'>👤 Acessar Painel do Técnico</button></div>
 <div class="two-columns"><section class="panel"><header class="panel-head"><h3>${t?htmlEscape(t.name):'Campeonato do dia'}</h3>${t?modeLabel(t)+' '+badge(t.status):''}</header><div class="panel-body">${t?`<p class="muted">${fmt(t.event_date)} • ${data.tournament_entries.filter(e=>e.tournament_id===t.id).length} clubes</p><div class="button-row"><button class="button" data-action="nav" data-page="standings">Ver grupos</button><button class="button" data-action="nav" data-page="matches">Ver chaveamento</button></div>`:notice('O administrador ainda não criou o primeiro campeonato.')}</div></section>
 <section class="panel"><header class="panel-head"><h3>Próximos confrontos</h3><button class="link-button" data-action="nav" data-page="matches">Ver todos</button></header><div class="panel-body games-list">${recentGames(4)}</div></section></div>
 <section class="panel"><header class="panel-head"><h3>Clubes participantes</h3><button class="link-button" data-action="nav" data-page="clubs">Ver elencos</button></header><div class="club-strip">${activeClubs().map(c=>`<div class="club-icon">${crest(c.id,'large')}<small>${htmlEscape(c.abbr)}</small></div>`).join('')}</div><div class="caption">Os escudos locais são ilustrações provisórias; o emblema COPOLLGA é a imagem original.</div></section>`;
}

function specialCupData(){return (data.special_cups||[]).find(c=>c.event_date==='2026-12-05')||null;}
function specialCupResolve(cup,slot){
 if(!slot)return null;
 if(slot.startsWith('W:'))return cup.scores?.[slot.slice(2)]?.winner||null;
 if(slot.startsWith('L:'))return cup.scores?.[slot.slice(2)]?.loser||null;
 return slot;
}
function specialCupLabel(cup,slot){
 if(!slot)return 'Participante a definir';
 const ref=slot.slice(2);
 if(slot.startsWith('W:')||slot.startsWith('L:')){
  const actual=specialCupResolve(cup,slot);
  if(actual)return specialCupLabel(cup,actual);
  const match=cup.fixtures.find(f=>f.id===ref);
  return (slot.startsWith('W:')?'Vencedor de ':'Perdedor de ')+(match?.name||ref);
 }
 const t=cup.teams[slot];
 return t?t.name+' • '+t.club:'Participante a definir';
}
function specialCupScorerStats(cup){
 const normalize=name=>String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'');
 const resolve=slot=>slot?.startsWith('W:')?cup.scores?.[slot.slice(2)]?.winner:slot?.startsWith('L:')?cup.scores?.[slot.slice(2)]?.loser:slot;
 const entries=[],knownIds=new Map(),totals=new Map();
 for(const f of cup.fixtures||[]){
  if(f.stage==='louca'||f.id==='louca')continue;
  for(let i=1;i<=f.legs;i++){
   const leg=cup.scores?.[f.id]?.['leg'+i];
   for(const row of Array.isArray(leg?.scorers)?leg.scorers:[]){
    if(!['a','b'].includes(row.side))continue;
    const slot=resolve(row.side==='a'?f.a:f.b),t=cup.teams?.[slot];
    let name=String(row.name||'').trim(),normalized=normalize(name);
    const goals=Number(row.goals);
    if(!t||!normalized||/^(golcontra|golscontra|contr[a]?|owngoal|autogol|autogolo)\d*$/.test(normalized)||!Number.isInteger(goals)||goals<1)continue;
    if(t.club==='Boca Juniors'&&['alexisanches','alexissanches','alexisanchez','alexissanchez'].includes(normalized)){name='Alexis Sánchez';normalized='alexissanchez';}
    const nameKey=JSON.stringify([slot,normalized]),id=row.player_id||null;
    entries.push({nameKey,slot,id,name,club:t.club,goals});
    if(id){if(!knownIds.has(nameKey))knownIds.set(nameKey,new Set());knownIds.get(nameKey).add(id);}
   }
  }
 }
 for(const row of entries){
  const ids=knownIds.get(row.nameKey);
  const id=row.id||(ids?.size===1?[...ids][0]:null);
  const key=id?JSON.stringify([row.slot,id]):row.nameKey;
  if(!totals.has(key))totals.set(key,{name:row.name,club:row.club,goals:0});
  const item=totals.get(key);item.goals+=row.goals;
 }
 return [...totals.values()].sort((a,b)=>b.goals-a.goals||a.name.localeCompare(b.name,'pt-BR')||a.club.localeCompare(b.club,'pt-BR'));
}
function specialCupScorersRanking(cup){
 const rows=specialCupScorerStats(cup);
 const leaders=rows.filter(x=>x.goals===rows[0]?.goals);
 let rank=0,previous=null;
 const body=rows.map((x,i)=>{if(x.goals!==previous){rank=i+1;previous=x.goals;}return '<tr><td>'+rank+'º</td><td><strong>'+htmlEscape(x.name)+'</strong></td><td>'+htmlEscape(x.club)+'</td><td><strong>'+x.goals+'</strong></td></tr>';}).join('');
 return '<section class="panel" id="specialCupScorersRanking"><header class="panel-head"><h3>⚽ Artilharia do Encerramento 2026</h3></header><div class="panel-body">'+
 (leaders.length?'<div class="note"><strong>🏆 '+(cup.status==='concluido'?(leaders.length>1?'Artilheiros do campeonato':'Artilheiro do campeonato'):'Liderança da artilharia')+'</strong><br/>'+leaders.map(x=>htmlEscape(x.name)+' • '+htmlEscape(x.club)).join(' / ')+' — '+rows[0].goals+' gol(s)</div>':'')+
 '<p class="muted small">Gols registrados em todas as fases, incluindo prorrogação. Copa Louça, gols contra e cobranças de pênaltis não entram na artilharia.</p></div><div class="table-overflow"><table><thead><tr><th>#</th><th>Jogador</th><th>Clube à época</th><th>Gols</th></tr></thead><tbody>'+(body||'<tr><td colspan="4">Nenhum goleador registrado.</td></tr>')+'</tbody></table></div></section>';
}
function specialCupView(){
 const cup=specialCupData();
 if(!cup)return sectionTitle('Torneio de Encerramento 2026')+notice('Torneio especial ainda não preparado.');
 const stages=[['preliminar','Fase preliminar — ida e volta'],['quartas','Quartas de final — ida e volta'],['semifinais','Semifinais — jogo único'],['terceiro','Disputa de 3º lugar'],['final','Grande final'],['louca','Copa Louça — jogo único']];
 const scores=cup.scores||{},total=cup.fixtures.length,finished=cup.fixtures.filter(f=>scores[f.id]?.winner).length;
 let out=sectionTitle('COPOLLGA • Encerramento 2026','Sábado 05/12/2026 • 10 participantes • mata-mata do flyer');
 out+=statsTiles([[10,'Participantes'],[finished+'/'+total,'Confrontos decididos'],[cup.status==='preparacao'?'Preparação':cup.status==='concluido'?'Concluído':'Em andamento','Situação']]);
 if(isAdmin()&&cup.status!=='concluido')out+='<div class="button-row"><button type="button" class="button gold" data-action="specialFinish">Concluir torneio após todos os resultados</button></div>';
 out+=notice('Ida e volta nas preliminares e quartas. Vale a SOMA dos placares, sem gol fora. Se o agregado empatar: prorrogação na volta e depois pênaltis, se continuar empatado. Semifinais, terceiro lugar e final são jogos únicos.');
 out+='<p class="muted small">Competição especial separada dos campeonatos tradicionais. O torneio passará a integrar o ranking oficial 5–3–2 automaticamente após sua conclusão. Antes disso, não gera pontos.</p>';
 for(const [stage,title] of stages){
  out+='<section class="panel"><header class="panel-head"><h3>'+htmlEscape(title)+'</h3></header><div class="stack-list">';
  for(const f of cup.fixtures.filter(f=>f.stage===stage)){
   const result=scores[f.id]||{};
   const left=stage==='louca'?(cup.louca_participants||[])[0]:f.a;
   const right=stage==='louca'?(cup.louca_participants||[])[1]:f.b;
   const a=specialCupResolve(cup,left),b=specialCupResolve(cup,right);
   const ready=Boolean(a&&b&&a!==b);
   const first=result.leg1,second=result.leg2;
   let summary='';
   if(first)summary='Ida: '+first.a+' × '+first.b;
   if(second)summary+=' | Volta: '+second.a+' × '+second.b;
   if(first&&f.legs===2){
    const agga=first.a+(second?.a||0),aggb=first.b+(second?.b||0);
    summary+=' | Agregado: '+agga+' × '+aggb;
   }
   if(first&&f.legs===1)summary='Placar: '+first.a+' × '+first.b;
   const decider=second||first;
   if(decider?.etA!=null)summary+=' | Prorrogação: '+decider.etA+' × '+decider.etB;
   if(decider?.penA!=null)summary+=' | Pênaltis: '+decider.penA+' × '+decider.penB;
   const winner=result.winner?cup.teams[result.winner]?.name:null;
   const authors=[first,second].filter(Boolean).map((leg,i)=>{const list=leg.scorers||[];return list.length?'<small>⚽ '+(f.legs===2?(i===0?'Ida: ':'Volta: '):'Goleadores: ')+list.map(x=>htmlEscape(x.name)+' ('+x.goals+')').join(' · ')+'</small>':'';}).join('');
   let action='';
   if(isAdmin()&&ready&&cup.status!=='concluido'){
    const leg=f.legs===2?(second?2:first?2:1):1;
    action='<button type="button" class="button xsmall" data-action="specialScore" data-id="'+htmlEscape(f.id)+'" data-leg="'+leg+'">'+(result.winner?'Corrigir resultado':first?'Registrar volta':'Lançar placar')+'</button>';
    if(first)action+='<button type="button" class="button xsmall" data-action="specialScorers" data-id="'+htmlEscape(f.id)+'" data-leg="1">⚽ Gols '+(f.legs===2?'ida':'do jogo')+'</button>';
    if(second)action+='<button type="button" class="button xsmall" data-action="specialScorers" data-id="'+htmlEscape(f.id)+'" data-leg="2">⚽ Gols volta</button>';
    if(second)action+='<button type="button" class="button xsmall" data-action="deleteSpecialScore" data-id="'+htmlEscape(f.id)+'" data-leg="2">🗑️ Apagar volta</button>';
    else if(first)action+='<button type="button" class="button xsmall" data-action="deleteSpecialScore" data-id="'+htmlEscape(f.id)+'" data-leg="1">🗑️ Apagar '+(f.legs===2?'ida':'placar')+'</button>';
   }
   out+='<div class="offer-row"><div><strong>'+htmlEscape(f.name)+'</strong><small>'+htmlEscape(specialCupLabel(cup,left))+' × '+htmlEscape(specialCupLabel(cup,right))+'</small>'+(summary?'<small>'+htmlEscape(summary)+'</small>':'')+(winner?'<small>🏆 Vencedor: '+htmlEscape(winner)+'</small>':'')+authors+'</div><div class="button-row">'+action+'</div></div>';
  }
  if(stage==='louca'&&isAdmin()&&cup.status!=='concluido'&&!scores.louca){
   const chosen=cup.louca_participants||[];
   const options=Object.entries(cup.teams).map(([id,t])=>'<option value="'+htmlEscape(id)+'">'+htmlEscape(t.name+' • '+t.club)+'</option>').join('');
   const select=(name,selected)=>'<select name="'+name+'" required><option value="">Selecionar participante</option>'+Object.entries(cup.teams).map(([id,t])=>'<option value="'+htmlEscape(id)+'" '+(selected===id?'selected':'')+'>'+htmlEscape(t.name+' • '+t.club)+'</option>').join('')+'</select>';
   out+='<div class="panel-body"><form id="specialLoucaForm"><p class="muted small">Os dois piores do ano devem ser definidos pela organização. Não há sorteio automático.</p><div class="form-grid"><label>Primeiro participante'+select('a',chosen[0])+'</label><label>Segundo participante'+select('b',chosen[1])+'</label></div><button type="submit" class="button">Salvar participantes da Copa Louça</button></form></div>';
  }
  out+='</div></section>';
 }
 out+=specialCupScorersRanking(cup);
 return out;
}
function openSpecialScore(id,leg){
 const cup=specialCupData();if(!cup||!isAdmin())return;
 const f=cup.fixtures.find(f=>f.id===id);if(!f||!Number.isInteger(leg)||leg<1||leg>f.legs)return;
 const left=f.stage==='louca'?(cup.louca_participants||[])[0]:f.a;
 const right=f.stage==='louca'?(cup.louca_participants||[])[1]:f.b;
 if(!specialCupResolve(cup,left)||!specialCupResolve(cup,right))return inform('Aguarde a definição dos participantes.','error');
 const result=(cup.scores||{})[id]||{},old=result['leg'+leg]||{},decisive=leg===f.legs;
 const label=leg===2?'Volta':'Jogo '+(f.legs===2?'de ida':'único');
 const num=(name,title,value)=>'<label>'+title+'<input type="number" name="'+name+'" min="0" max="99" '+(name==='a'||name==='b'?'required ':'')+'value="'+(value??'')+'"/></label>';
 let content='<h2>'+htmlEscape(f.name)+' — '+label+'</h2><p class="muted">'+htmlEscape(specialCupLabel(cup,left))+' × '+htmlEscape(specialCupLabel(cup,right))+'</p>';
 if(leg===2)content+='<p class="muted small">Informe os gols pela ordem dos participantes exibida, mesmo que o mando da volta seja invertido. Ida: '+result.leg1.a+' × '+result.leg1.b+'.</p>';
 content+='<form id="specialScoreForm"><input type="hidden" name="fixture" value="'+htmlEscape(id)+'"/><input type="hidden" name="leg" value="'+leg+'"/><div class="form-grid">'+num('a','Gols do 1º participante',old.a)+num('b','Gols do 2º participante',old.b)+'</div>';
 if(decisive)content+='<p class="muted small">Preencha prorrogação APENAS se houver empate no agregado (ou no jogo único). Informe 0 × 0 caso ninguém marque. Se a prorrogação também empatar, informe os pênaltis. Caso contrário, deixe os campos vazios.</p><div class="form-grid">'+num('etA','Prorrogação • 1º',old.etA)+num('etB','Prorrogação • 2º',old.etB)+num('penA','Pênaltis • 1º',old.penA)+num('penB','Pênaltis • 2º',old.penB)+'</div>';
 content+='<button type="submit" class="button gold block">Salvar resultado</button></form>';
 modal(content);
}
async function saveSpecialScore(form){
 if(!isAdmin())return inform('Apenas a administração pode registrar resultados.','error');
 const cup=specialCupData();if(!cup)return;
 const numeric=(name)=>!form.elements[name]||form.elements[name].value.trim()===''?null:Number(form.elements[name].value);
 const args={p_cup:cup.id,p_fixture:form.elements.fixture.value,p_leg:Number(form.elements.leg.value),p_a:numeric('a'),p_b:numeric('b'),p_et_a:numeric('etA'),p_et_b:numeric('etB'),p_pen_a:numeric('penA'),p_pen_b:numeric('penB')};
 if(!confirm('Salvar o placar deste confronto da Copa de Encerramento?'))return;
 const done=await request(()=>sb.rpc('save_special_cup_score',args),'Placar salvo no torneio especial.');
 if(done!==null){closeModal();openSpecialScorers(args.p_fixture,args.p_leg);}
}

function specialScorerSides(cup,f){
 const slots=f.stage==='louca'?(cup.louca_participants||[]):[f.a,f.b];
 return slots.map(slot=>{const ref=specialCupResolve(cup,slot);return cup.teams[ref]||{};});
}
function specialScorerRow(side,team,entry){
 const players=data.players.filter(p=>(p.is_active!==false&&p.club_id===team.club_id)||p.id===entry?.player_id).sort((a,b)=>a.name.localeCompare(b.name));
 const id=entry?.player_id||'',count=entry?.goals??1;
 const opts=players.map(p=>'<option value="'+htmlEscape(p.id)+'" '+(id===p.id?'selected':'')+'>'+htmlEscape(p.name)+'</option>').join('');
 const name=id?'':entry?.name||'';
 return '<div class="special-scorer-row" data-side="'+side+'" style="border-bottom:1px solid #ffffff22;padding:9px 0">'+
 '<div class="form-grid"><label>Jogador<select name="player_id"><option value="">Nome não cadastrado</option>'+opts+'</select></label>'+
 '<label>Quantidade de gols<input type="number" min="1" max="99" name="goals" required value="'+count+'"/></label></div>'+
 '<label>Nome manual (se não cadastrado)<input name="player_name" maxlength="100" placeholder="Nome do atleta" value="'+htmlEscape(name)+'"/></label>'+
 '<button type="button" class="button xsmall" data-action="removeSpecialScorer">Remover jogador</button></div>';
}
function appendSpecialScorer(side){
 const form=document.querySelector('#specialScorersForm');if(!form)return;
 const cup=specialCupData(),f=cup?.fixtures.find(x=>x.id===form.elements.fixture.value);
 if(!f)return;
 const team=specialScorerSides(cup,f)[side==='a'?0:1];
 const list=form.querySelector('.special-scorer-list[data-side="'+side+'"]');
 if(list)list.insertAdjacentHTML('beforeend',specialScorerRow(side,team,null));
}
function openSpecialScorers(id,leg){
 const cup=specialCupData();if(!cup||!isAdmin()||cup.status==='concluido')return;
 const f=cup.fixtures.find(x=>x.id===id),match=cup.scores?.[id]?.['leg'+leg];
 if(!f||!match)return inform('Registre o placar antes de informar os gols.','error');
 const teams=specialScorerSides(cup,f);
 const block=(side,index)=>{
  const t=teams[index],n=Number(match[side]||0)+Number(match[side==='a'?'etA':'etB']||0);
  return '<section style="padding:12px 0;border-bottom:1px solid #ffffff33"><h3>'+htmlEscape(t.name+' • '+t.club)+'</h3>'+
  '<p class="muted small">'+n+' gol(s) incluindo prorrogação</p>'+
  '<div class="special-scorer-list" data-side="'+side+'">'+(match.scorers||[]).filter(x=>x.side===side).map(x=>specialScorerRow(side,t,x)).join('')+'</div>'+
  (n>0?'<button type="button" class="button xsmall" data-action="addSpecialScorer" data-side="'+side+'">+ Adicionar jogador</button>':'')+'</section>';
 };
 modal('<h2>⚽ Quem marcou os gols?</h2><p class="muted small">Informe os jogadores desta partida. Pênaltis não contam como gols. Pode completar depois, caso ainda não saiba os nomes.</p>'+
 '<form id="specialScorersForm"><input type="hidden" name="fixture" value="'+htmlEscape(id)+'"/><input type="hidden" name="leg" value="'+leg+'"/>'+
 block('a',0)+block('b',1)+'<button class="button gold block" type="submit">Salvar goleadores</button></form>');
}
async function saveSpecialScorers(form){
 if(!isAdmin())return inform('Somente administração.','error');
 const cup=specialCupData(),fixture=form.elements.fixture.value,leg=Number(form.elements.leg.value);
 const f=cup?.fixtures.find(x=>x.id===fixture),match=cup?.scores?.[fixture]?.['leg'+leg];
 if(!f||!match)return inform('Placar indisponível.','error');
 const teams=specialScorerSides(cup,f),scorers=[];
 for(const row of form.querySelectorAll('.special-scorer-row')){
  const side=row.dataset.side,id=row.querySelector('[name="player_id"]').value||null;
  const p=id?data.players.find(x=>x.id===id):null;
  const name=p?.name||row.querySelector('[name="player_name"]').value.trim();
  const goals=Number(row.querySelector('[name="goals"]').value);
  if(!name||!['a','b'].includes(side)||!Number.isInteger(goals)||goals<1||goals>99)return inform('Informe nome e gols de cada atleta.','error');
  if(p&&(p.is_active===false||p.club_id!==teams[side==='a'?0:1].club_id)&&!(match.scorers||[]).some(x=>x.side===side&&x.player_id===id))return inform('Jogador não pertence ao elenco ativo deste clube.','error');
  scorers.push({side,name,goals,player_id:id});
 }
 for(const side of ['a','b']){
  const sum=scorers.filter(x=>x.side===side).reduce((n,x)=>n+x.goals,0);
  const max=Number(match[side]||0)+Number(match[side==='a'?'etA':'etB']||0);
  if(sum>max)return inform('Gols atribuídos ultrapassam o placar da equipe.','error');
 }
 const done=await request(()=>sb.rpc('save_special_cup_scorers',{p_cup:cup.id,p_fixture:fixture,p_leg:leg,p_scorers:scorers}),'Goleadores registrados.');
 if(done!==null)closeModal();
}

async function saveSpecialLouca(form){
 if(!isAdmin())return;
 const cup=specialCupData();if(!cup)return;
 const a=form.elements.a.value,b=form.elements.b.value;
 if(!a||!b||a===b)return inform('Selecione dois participantes diferentes.','error');
 if(!confirm('Confirmar os dois participantes da Copa Louça de 2026?'))return;
 await request(()=>sb.rpc('set_special_cup_louca',{p_cup:cup.id,p_a:a,p_b:b}),'Copa Louça definida.');
}

function tournamentsView(){const t=tournament();return `${sectionTitle('Campeonatos','Crie edições com 4 a 10 clubes, dois grupos e confrontos somente de ida.')}
 ${isAdmin()?`<section class="panel"><header class="panel-head"><h3>+ Novo campeonato do dia</h3></header><form id="createTournamentForm" class="panel-body"><div class="form-grid"><label>Nome da edição<input name="name" required minlength="3" maxlength="100" value="Copa COPOLLGA" /></label><label>Data<input type="date" name="date" required value="${new Date().toISOString().slice(0,10)}" /></label></div><label>Tipo do campeonato<select name="mode" required style="padding:10px;background:#0c1a2f;color:#f3f6ff;border:1px solid #3c506c;border-radius:8px;max-width:300px"><option value="test" selected>🧪 TESTE — não pontua no ranking</option><option value="official">🏆 OFICIAL — pontua no ranking</option></select></label><p class="muted">Selecione entre 4 e 10 clubes. O sorteio e os jogos internos dos grupos serão gerados automaticamente, com uma única ida. Você deve escolher explicitamente OFICIAL para uma competição real.</p><div class="club-checks">${activeClubs().map(c=>`<label class="club-check"><input type="checkbox" name="clubs" value="${c.id}" checked/> ${crest(c.id,'tiny')} ${htmlEscape(c.name)}</label>`).join('')}</div><div class="button-row"><button class="button gold" type="submit">Sortear grupos e gerar partidas</button></div></form></section>`:''}
 <section class="panel"><header class="panel-head"><h3>Edições cadastradas</h3></header><div class="stack-list">${data.tournaments.map(c=>`<button class="league-row ${c.id===t?.id?'selected':''}" data-action="pickTourney" data-id="${c.id}"><div><strong>${htmlEscape(c.name)}</strong><small>${fmt(c.event_date)} • ${data.tournament_entries.filter(x=>x.tournament_id===c.id).length} clubes • ${modeLabel(c)}</small></div>${badge(c.status)}</button>`).join('')||notice('Sem campeonatos. Crie uma edição como administrador.')}</div></section>`;}
function matchCard(m){const done=m.status==='finalizada'; const score=done?`<div class="score">${m.home_goals}<span>:</span>${m.away_goals}</div>`:`<div class="score undecided">×</div>`;
return `<article class="match"><span class="match-meta">${stageNames[m.stage]}${m.group_code?' • Grupo '+m.group_code:''}${m.stage==='grupos'?' • Rodada '+m.round_no:''}</span><div class="match-body"><span class="match-team left">${team(m.home_club_id,true)}</span>${score}<span class="match-team right">${team(m.away_club_id,true)}</span></div>${done&&m.home_pen!=null?`<small class="pen-score">Pênaltis: ${m.home_pen} a ${m.away_pen}</small>`:''}<div class="match-actions">${isAdmin()?`<button class="button xsmall" data-action="score" data-id="${m.id}">Lançar placar</button>${done?`<button class="button xsmall" data-action="goal" data-id="${m.id}">Registrar gols</button>`:''}`:''}</div></article>`;}

function agendaView(){
 const clubs=data.clubs.slice().sort((a,b)=>a.name.localeCompare(b.name));
 if(agendaClubId!=='all'&&!clubs.some(c=>c.id===agendaClubId))agendaClubId='all';
 const tournamentLookup=new Map(data.tournaments.map(t=>[t.id,t]));
 const eligible=data.tournaments.filter(t=>agendaMode==='all'||(agendaMode==='test'?t.is_test:!t.is_test));
 const eligibleIds=new Set(eligible.map(t=>t.id));
 const filtered=data.matches.filter(m=>eligibleIds.has(m.tournament_id)&&(agendaClubId==='all'||m.home_club_id===agendaClubId||m.away_club_id===agendaClubId));
 const pending=filtered.filter(m=>m.status==='agendada'),finished=filtered.filter(m=>m.status==='finalizada');
 const displayed=(agendaStatus==='pending'?pending:agendaStatus==='finished'?finished:filtered).slice().sort((a,b)=>{
  if(agendaStatus==='all'&&a.status!==b.status)return a.status==='agendada'?-1:1;
  const d=String(tournamentLookup.get(a.tournament_id)?.event_date||'').localeCompare(String(tournamentLookup.get(b.tournament_id)?.event_date||''));
  if(d)return agendaStatus==='finished'?-d:d;
  return stageOrder.indexOf(a.stage)-stageOrder.indexOf(b.stage)||Number(a.round_no||0)-Number(b.round_no||0);
 });
 const modeButtons=[['official','🏆 Oficiais'],['test','🧪 Testes'],['all','Todas']].map(([id,label])=>`<button type='button' class='button xsmall ${agendaMode===id?'gold':''}' data-action='agendaMode' data-mode='${id}' aria-pressed='${agendaMode===id}'>${label}</button>`).join('');
 const statusButtons=[['pending','A disputar'],['finished','Finalizadas'],['all','Todos os jogos']].map(([id,label])=>`<button type='button' class='button xsmall ${agendaStatus===id?'gold':''}' data-action='agendaStatus' data-status='${id}' aria-pressed='${agendaStatus===id}'>${label}</button>`).join('');
 const clubSelect=`<label class='select-label'>Clube <select id='agendaClubSelect'><option value='all' ${agendaClubId==='all'?'selected':''}>Todos os clubes</option>${clubs.map(c=>`<option value='${c.id}' ${agendaClubId===c.id?'selected':''}>${htmlEscape(c.name)}</option>`).join('')}</select></label>`;
 const fixturesByTournament=new Map();
 for(const m of displayed){if(!fixturesByTournament.has(m.tournament_id))fixturesByTournament.set(m.tournament_id,[]);fixturesByTournament.get(m.tournament_id).push(m);}
 const matchRow=m=>{
  const t=tournamentLookup.get(m.tournament_id),done=m.status==='finalizada',stage=`${stageNames[m.stage]||m.stage}${m.group_code?' • Grupo '+m.group_code:''}${m.stage==='grupos'?' • Rodada '+m.round_no:''}`;
  const score=done?`${m.home_goals} × ${m.away_goals}`:'×';
  const pen=done&&m.home_pen!=null&&m.away_pen!=null?`<small>Pênaltis: ${m.home_pen} × ${m.away_pen}</small>`:'';
  return `<div class='offer-row'><div><strong>${htmlEscape(club(m.home_club_id).name)} ${score} ${htmlEscape(club(m.away_club_id).name)}</strong><small>${htmlEscape(stage)}</small>${pen}</div><div class='button-row' style='margin-top:0'><span class='pill'>${done?'Finalizada':'A disputar'}</span><button type='button' class='button xsmall' data-action='agendaOpenTournament' data-id='${m.tournament_id}'>Ver campeonato</button></div></div>`;
 };
 return `${sectionTitle('Agenda da COPOLLGA','Consulte os confrontos e resultados da liga, sem necessidade de definir horários para as partidas.')}
 <section class='panel'><div class='panel-body'><div class='button-row' role='group' aria-label='Tipo de competição' style='margin-top:0'>${modeButtons}</div><div class='button-row' role='group' aria-label='Situação das partidas'>${statusButtons}</div><div class='button-row'>${clubSelect}</div></div></section>
 ${statsTiles([[filtered.length,'Jogos no filtro'],[pending.length,'A disputar'],[finished.length,'Finalizados'],[eligible.length,'Edições']])}
 ${[...fixturesByTournament.entries()].map(([id,matches])=>{const t=tournamentLookup.get(id);return `<section class='panel'><header class='panel-head'><h3>${htmlEscape(t?.name||'Campeonato')} • ${modeLabel(t)}</h3><span class='muted small'>${t?.event_date?'Data da edição: '+fmt(t.event_date)+' • ':''}${matches.length} ${matches.length===1?'jogo':'jogos'}</span></header><div class='stack-list'>${matches.map(matchRow).join('')}</div></section>`;}).join('')||
 notice(agendaStatus==='pending'?'Nenhum confronto a disputar encontrado. A edição de teste atual já foi concluída; selecione 🧪 Testes e Finalizadas para consultar os resultados.':'Nenhuma partida encontrada para os filtros selecionados.')}
 <p class='muted small'>A data mostrada é a data da edição do campeonato, não o horário de início de cada jogo. Os confrontos não exigem agendamento de horário; os resultados aparecem quando o placar é registrado.</p>`;
}

function matchesView(){const t=tournament();if(!t)return sectionTitle('Partidas')+notice('Crie um campeonato para visualizar os confrontos.');const ms=data.matches.filter(m=>m.tournament_id===t.id);return `${sectionTitle('Partidas e chaveamento',`Regulamento COPOLLGA • ${t.name} • ${modeLabel(t)}`,`<div class="button-row">${selectedTourneyPicker()}${isAdmin()&&t.status!=='concluido'?'<button class="button gold" data-action="advance">Gerar próxima fase</button>':''}<button class="button" data-action="share">Compartilhar</button></div>`)}
 ${notice('1º de cada grupo avança direto; 2º × 3º cruzados disputam duas vagas na semifinal (6+ clubes). Depois: final, terceiro lugar e Copa-Louça. O perdedor da Copa-Louça lava a louça comum. Para 4–5 clubes, as semifinais são diretas.')}
 <div class="stage-track">${[['grupos','Grupos'],['playoffs','Playoffs'],['semifinais','Semifinais'],['finais','Finais'],['concluido','Concluído']].map(([s,n])=>`<div class="track-item ${s===t.status?'now':''}">${n}</div>`).join('')}</div>
 ${stageOrder.map(stage=>{const list=ms.filter(m=>m.stage===stage);if(!list.length)return '';return `<section class="panel"><header class="panel-head"><h3>${stageNames[stage]}</h3><span class="muted small">${list.length} ${list.length===1?'partida':'partidas'}</span></header><div class="matches-grid">${list.sort((a,b)=>a.round_no-b.round_no).map(matchCard).join('')}</div></section>`}).join('')||notice('Nenhum confronto gerado.')}<div class="caption">Os resultados só podem ser alterados pelo administrador. Para evitar chaves inconsistentes, placares de fases anteriores são bloqueados depois do avanço.</div>`;}
function standingsView(){const t=tournament();if(!t)return sectionTitle('Classificação')+notice('Sem campeonato.'); const r=data.group_standings.filter(x=>x.tournament_id===t.id);return `${sectionTitle('Classificação por grupos',`3 pontos por vitória, 1 pelo empate; desempate por saldo, gols pró, vitórias e nome. ${modeLabel(t)}`,selectedTourneyPicker())}
 <div class="two-columns">${['A','B'].map(g=>`<section class="panel"><header class="panel-head"><h3>Grupo ${g}</h3><small>Confrontos internos • Ida</small></header><div class="table-overflow"><table><thead><tr><th>#</th><th>Clube</th><th>J</th><th>V</th><th>E</th><th>D</th><th>SG</th><th>Pts</th></tr></thead><tbody>${r.filter(x=>x.group_code===g).sort((a,b)=>a.placing-b.placing).map(x=>`<tr><td><span class="placement ${x.placing===1?'qualified':x.placing<=3?'playoff':''}">${x.placing}</span></td><td>${team(x.club_id,true)}</td><td>${x.played}</td><td>${x.wins}</td><td>${x.draws}</td><td>${x.losses}</td><td>${x.gd}</td><td><b>${x.points}</b></td></tr>`).join('')}</tbody></table></div></section>`).join('')}</div>${notice('Em grupos com 3 ou mais clubes, 1º direto à semifinal; 2º e 3º vão ao playoff cruzado. Em dias com 4–5 participantes, 1º e 2º jogam semifinais diretas.')}`;}
function clubsView(){const clubs=activeClubs(),clubSel=selectedClub==='all'||!clubs.some(c=>c.id===selectedClub)?clubs[0]?.id:selectedClub;const ps=activePlayers().filter(p=>p.club_id===clubSel&&p.name.toLowerCase().includes(playerSearch.toLowerCase())).sort((a,b)=>a.name.localeCompare(b.name));const c=club(clubSel);
return `${sectionTitle('Clubes e elencos','Dados históricos recuperados do PES 2011. Confirme as transferências atuais e os atributos antes de oficializar.')}
<div class="club-strip compact">${clubs.map(x=>`<button class="club-icon clickable ${clubSel===x.id?'selected':''}" data-action="club" data-id="${x.id}"><img class="club-list-shield" src="./assets/${htmlEscape(x.crest_file||'')}" alt="Escudo de ${htmlEscape(x.name)}" loading="lazy" width="52" height="78" onerror="this.style.display='none';this.nextElementSibling.style.display='grid'"/><span class="club-list-shield-fallback" style="display:none">${htmlEscape(x.abbr||x.name.slice(0,2))}</span><small class="club-name-label">${htmlEscape(x.name)}</small></button>`).join('')}</div><section class="panel"><header class="panel-head"><h3>${htmlEscape(c.name)} • ${ps.length} jogadores</h3><div class='button-row' style='margin-top:0'><small>${c.coach_id?'Técnico: '+htmlEscape(person(c.coach_id).display_name):'Sem técnico atribuído'}</small><button class='button xsmall' type='button' data-action='clubHistory' data-id='${c.id}'>📖 Ver histórico</button></div></header><div class="panel-body"><label class="search-box">Buscar jogador<input id="searchPlayers" placeholder="Nome do jogador" value="${htmlEscape(playerSearch)}"/></label><div class="table-overflow"><table><thead><tr><th>Jogador</th><th>Posição</th><th>Camisa</th><th>Overall</th><th></th></tr></thead><tbody>${ps.map(p=>`<tr><td>${playerProfileLink(p)}</td><td>${htmlEscape(p.position||'—')}</td><td>${p.shirt_no??'—'}</td><td>${p.overall??'—'}</td><td>${isAdmin()?`<button class="button xsmall" data-action="editPlayer" data-id="${p.id}">Editar</button>`:''}</td></tr>`).join('')||`<tr><td colspan="5">Nenhum jogador identificado neste clube.</td></tr>`}</tbody></table></div></div></section>`;}
function scorerStats(){const t=tournament();if(!t)return [];const matchLookup=new Map(data.matches.filter(x=>x.tournament_id===t.id&&x.stage!=='louca').map(x=>[x.id,x]));const totals=new Map();for(const row of data.match_goals){if(!matchLookup.has(row.match_id))continue;const p=player(row.player_id);const k=row.player_id;if(!totals.has(k))totals.set(k,{id:k,name:p.name,club_id:row.club_id,goals:0,games:0});const item=totals.get(k);item.goals+=row.goals;item.games+=1;}return [...totals.values()].sort((a,b)=>b.goals-a.goals||a.name.localeCompare(b.name));}
function scorersView(){const t=tournament();return `${sectionTitle('Artilharia',t?`Gols do campeonato ${t.name} • ${modeLabel(t)} (Copa-Louça separada)`:'Sem campeonato',t?selectedTourneyPicker():'')}
 <section class="panel"><header class="panel-head"><h3>Goleadores</h3></header><div class="table-overflow"><table><thead><tr><th>#</th><th>Jogador</th><th>Clube à época</th><th>Gols</th><th>Jogos com gol</th></tr></thead><tbody>${scorerStats().map((x,i)=>`<tr><td>${i+1}º</td><td><b>${htmlEscape(x.name)}</b></td><td>${team(x.club_id,true)}</td><td><b>${x.goals}</b></td><td>${x.games}</td></tr>`).join('')||'<tr><td colspan="5">Registre os autores dos gols nas partidas finalizadas.</td></tr>'}</tbody></table></div></section>`;}
function clubPerformance(mode=statsMode){
 const modes=data.tournaments.filter(t=>mode==='all'||(mode==='test'?t.is_test:!t.is_test));
 const ids=new Set(modes.map(t=>t.id));
 const games=data.matches.filter(m=>ids.has(m.tournament_id)&&m.status==='finalizada'&&m.home_goals!==null&&m.away_goals!==null&&Number.isFinite(Number(m.home_goals))&&Number.isFinite(Number(m.away_goals)));
 const rows=new Map(data.clubs.map(c=>[c.id,{club:c,j:0,v:0,e:0,d:0,gf:0,ga:0}]));
 for(const m of games){
  const home=rows.get(m.home_club_id),away=rows.get(m.away_club_id);
  if(!home||!away)continue;
  const hg=Number(m.home_goals),ag=Number(m.away_goals);
  home.j++;away.j++;home.gf+=hg;home.ga+=ag;away.gf+=ag;away.ga+=hg;
  if(hg>ag){home.v++;away.d++;}
  else if(hg<ag){away.v++;home.d++;}
  else{home.e++;away.e++;}
 }
 const sorted=[...rows.values()].map(x=>({...x,sg:x.gf-x.ga,aproveitamento:x.j?Math.round(100*(3*x.v+x.e)/(3*x.j)):0})).sort((a,b)=>b.aproveitamento-a.aproveitamento||b.v-a.v||b.sg-a.sg||b.gf-a.gf||a.club.name.localeCompare(b.club.name));
 return {games,rows:sorted};
}
function statsView(){
 const {games,rows}=clubPerformance(),active=rows.filter(x=>x.j>0);
 const goals=games.reduce((sum,m)=>sum+Number(m.home_goals)+Number(m.away_goals),0);
 const modeButtons=[['official','🏆 Oficiais'],['test','🧪 Testes'],['all','Todas']].map(([id,label])=>`<button type='button' class='button xsmall ${statsMode===id?'gold':''}' data-action='statsMode' data-mode='${id}' aria-pressed='${statsMode===id}'>${label}</button>`).join('');
 return `${sectionTitle('Estatísticas dos clubes','Desempenho acumulado dos clubes nas partidas finalizadas, calculado automaticamente a partir dos placares registrados.',`<button type='button' class='button gold' data-action='nav' data-page='records'>🏆 Ver recordes</button><button type='button' class='button' data-action='nav' data-page='compare'>⚔ Comparar clubes</button>`)}
 <div class='button-row' role='group' aria-label='Filtrar campeonatos por tipo' style='margin:0 0 18px'>${modeButtons}</div>
 ${statsTiles([[games.length,'Jogos finalizados'],[goals,'Gols marcados'],[active.length,'Clubes que jogaram'],[active[0]?active[0].aproveitamento+'%':'—','Melhor aproveitamento']])}
 ${!games.length?notice(statsMode==='official'?'Ainda não há partidas de campeonatos oficiais finalizadas. Clique em Testes para visualizar as estatísticas das simulações já realizadas.':'Nenhuma partida finalizada neste filtro.'):''}
 <section class='panel'><header class='panel-head'><h3>Desempenho por clube</h3><span class='muted small'>${statsMode==='official'?'Somente campeonatos oficiais':statsMode==='test'?'Somente campeonatos de teste':'Oficiais e testes'}</span></header>
 <div class='table-overflow'><table><thead><tr><th>#</th><th>Clube</th><th>J</th><th>V</th><th>E</th><th>D</th><th>GP</th><th>GC</th><th>SG</th><th>Apr.</th><th>Histórico</th></tr></thead><tbody>
 ${rows.map((x,i)=>`<tr><td>${i+1}º</td><td>${team(x.club.id,true)}</td><td>${x.j}</td><td>${x.v}</td><td>${x.e}</td><td>${x.d}</td><td>${x.gf}</td><td>${x.ga}</td><td>${x.sg}</td><td><strong>${x.j?x.aproveitamento+'%':'—'}</strong></td><td><button type='button' class='button xsmall' data-action='clubHistory' data-id='${x.club.id}'>Ver jogos</button></td></tr>`).join('')||'<tr><td colspan="11">Nenhum clube cadastrado.</td></tr>'}
 </tbody></table></div></section>
 ${notice('J = jogos; V = vitórias; E = empates; D = derrotas; GP = gols pró; GC = gols contra; SG = saldo de gols; Apr. = aproveitamento de pontos (3 por vitória, 1 por empate). Empates decididos nos pênaltis contam como empate nesta estatística. Inclui a Copa-Louça; o ranking oficial 5–3–2 permanece separado.')}
 `;}
function historyView(){
 const current=data.clubs.some(c=>c.id===historyClubId)?historyClubId:(selectedClub!=='all'&&data.clubs.some(c=>c.id===selectedClub)?selectedClub:data.clubs[0]?.id);
 historyClubId=current||'';
 const chosen=club(historyClubId);
 const eligible=data.tournaments.filter(t=>historyMode==='all'||(historyMode==='test'?t.is_test:!t.is_test));
 const tournamentIds=new Set(eligible.map(t=>t.id));
 const matches=data.matches.filter(m=>tournamentIds.has(m.tournament_id)&&m.status==='finalizada'&&(m.home_club_id===historyClubId||m.away_club_id===historyClubId)&&m.home_goals!=null&&m.away_goals!=null);
 const summary={j:matches.length,v:0,e:0,d:0,gf:0,ga:0};
 for(const m of matches){const home=m.home_club_id===historyClubId;const gf=Number(home?m.home_goals:m.away_goals),ga=Number(home?m.away_goals:m.home_goals);summary.gf+=gf;summary.ga+=ga;if(gf>ga)summary.v++;else if(gf<ga)summary.d++;else summary.e++;}
 const achievement=summary.j?Math.round((summary.v*3+summary.e)*100/(summary.j*3)):0;
 const clubPicker=`<label class='select-label'>Clube <select id='historyClubSelect'>${data.clubs.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(c=>`<option value='${c.id}' ${c.id===historyClubId?'selected':''}>${htmlEscape(c.name)}</option>`).join('')}</select></label>`;
 const modeFilters=[['official','🏆 Oficiais'],['test','🧪 Testes'],['all','Todas']].map(([mode,label])=>`<button type='button' class='button xsmall ${historyMode===mode?'gold':''}' data-action='historyMode' data-mode='${mode}' aria-pressed='${historyMode===mode}'>${label}</button>`).join('');
 const tournamentsWithGames=eligible.map(t=>({t,games:matches.filter(m=>m.tournament_id===t.id)})).filter(x=>x.games.length).sort((a,b)=>String(b.t.event_date||b.t.created_at||'').localeCompare(String(a.t.event_date||a.t.created_at||'')));
 return `${sectionTitle('Histórico de clubes','Consulte os jogos finalizados, placares e desempenho de cada equipe da COPOLLGA.',`<button class='button' data-action='nav' data-page='stats'>📊 Ver estatísticas gerais</button>`)}
 <section class='panel'><div class='panel-body'><div class='button-row' style='margin-top:0'>${clubPicker}</div><div class='button-row' role='group' aria-label='Filtrar o histórico de campeonatos'>${modeFilters}</div><div class='button-row' style='margin-top:16px'>${crest(historyClubId,'large')} <strong>${htmlEscape(chosen.name)}</strong> <span class='muted small'>${chosen.coach_id?'Técnico: '+htmlEscape(person(chosen.coach_id).display_name):'Sem técnico atribuído'}</span></div></div></section>
 ${statsTiles([[summary.j,'Jogos'],[summary.v,'Vitórias'],[summary.e,'Empates'],[summary.d,'Derrotas'],[summary.gf,'Gols marcados'],[summary.ga,'Gols sofridos'],[summary.gf-summary.ga,'Saldo de gols'],[summary.j?achievement+'%':'—','Aproveitamento']])}
 ${tournamentsWithGames.map(({t,games})=>`<section class='panel'><header class='panel-head'><h3>${htmlEscape(t.name)} • ${modeLabel(t)}</h3><span class='muted small'>${fmt(t.event_date)} • ${games.length} ${games.length===1?'partida':'partidas'}</span></header><div class='stack-list'>${games.slice().sort((a,b)=>stageOrder.indexOf(b.stage)-stageOrder.indexOf(a.stage)||Number(b.round_no||0)-Number(a.round_no||0)||String(b.created_at||'').localeCompare(String(a.created_at||''))).map(m=>{
   const home=m.home_club_id===historyClubId, gf=Number(home?m.home_goals:m.away_goals),ga=Number(home?m.away_goals:m.home_goals);
   const result=gf>ga?'Vitória':gf<ga?'Derrota':'Empate';
   const pen=m.home_pen!=null&&m.away_pen!=null?` • Pênaltis: ${m.home_pen}–${m.away_pen}`:'';
   const penWinner=gf===ga&&m.home_pen!=null&&m.away_pen!=null&&m.home_pen!==m.away_pen?((home?m.home_pen>m.away_pen:m.away_pen>m.home_pen)?' • Venceu nos pênaltis':' • Perdeu nos pênaltis'):'';
   return `<div class='offer-row'><div><strong>${htmlEscape(stageNames[m.stage]||m.stage)}${m.group_code?' • Grupo '+htmlEscape(m.group_code):''}</strong><small>${htmlEscape(club(m.home_club_id).name)} ${m.home_goals} × ${m.away_goals} ${htmlEscape(club(m.away_club_id).name)}</small><small>${htmlEscape(result+pen+penWinner)}</small></div><span class='pill'>${htmlEscape(result)}</span></div>`;
  }).join('')}</div></section>`).join('')||notice(historyMode==='official'?'Este clube ainda não tem partidas oficiais finalizadas. Selecione Testes para consultar as simulações.':'Nenhuma partida finalizada para este clube no filtro escolhido.')}
 <p class='muted small'>Aproveitamento: pontos conquistados ÷ pontos possíveis. Empates resolvidos nos pênaltis contam como empate nas estatísticas. Os campeonatos de teste não alteram o ranking oficial.</p>`;
}
function recordsView(){
 const {games,rows}=clubPerformance(recordsMode);
 const active=rows.filter(r=>r.j>0);
 const tournaments=new Map(data.tournaments.map(t=>[t.id,t]));
 const isOfficial=recordsMode==='official',modeName=isOfficial?'oficiais':recordsMode==='test'?'de teste':'oficiais e de teste';
 const filters=[['official','🏆 Oficiais'],['test','🧪 Testes'],['all','Todas']].map(([mode,label])=>`<button type='button' class='button xsmall ${recordsMode===mode?'gold':''}' data-action='recordsMode' data-mode='${mode}' aria-pressed='${recordsMode===mode}'>${label}</button>`).join('');
 const victories=active.slice().sort((a,b)=>b.v-a.v||b.j-a.j||b.sg-a.sg||a.club.name.localeCompare(b.club.name));
 const offenses=active.slice().sort((a,b)=>(b.gf/b.j)-(a.gf/a.j)||b.gf-a.gf||b.j-a.j||a.club.name.localeCompare(b.club.name));
 const defenses=active.slice().sort((a,b)=>(a.ga/a.j)-(b.ga/b.j)||b.j-a.j||a.ga-b.ga||a.club.name.localeCompare(b.club.name));
 const blowouts=games.filter(m=>Number(m.home_goals)!==Number(m.away_goals)).map(m=>({...m,margin:Math.abs(Number(m.home_goals)-Number(m.away_goals))})).sort((a,b)=>b.margin-a.margin||Math.max(Number(b.home_goals),Number(b.away_goals))-Math.max(Number(a.home_goals),Number(a.away_goals))||String(b.created_at||'').localeCompare(String(a.created_at||'')));
 const bestBlowout=blowouts[0];
 const average=(v,j)=>j?(v/j).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
 const topClubs=(items,display)=>`<div class='table-overflow'><table><thead><tr><th>#</th><th>Clube</th><th>Indicador</th><th>Jogos</th><th></th></tr></thead><tbody>${items.slice(0,5).map((r,i)=>`<tr><td>${i+1}º</td><td>${team(r.club.id,true)}</td><td><strong>${htmlEscape(display(r))}</strong></td><td>${r.j}</td><td><button type='button' class='button xsmall' data-action='clubHistory' data-id='${r.club.id}'>Ver jogos</button></td></tr>`).join('')||'<tr><td colspan="5">Ainda não há partidas finalizadas neste filtro.</td></tr>'}</tbody></table></div>`;
 return `${sectionTitle('Recordes da COPOLLGA','Marcas históricas calculadas pelos placares registrados, separando campeonatos oficiais e de teste.')}
 <div class='button-row' role='group' aria-label='Tipo de campeonato dos recordes' style='margin:0 0 18px'>${filters}</div>
 ${statsTiles([[games.length,'Partidas analisadas'],[active.length,'Clubes participantes'],[victories[0]?victories[0].v:'—','Maior nº de vitórias'],[bestBlowout?bestBlowout.margin:'—','Maior diferença de gols']])}
 ${!games.length?notice(isOfficial?'Ainda não existem partidas oficiais finalizadas. Selecione Testes para consultar os recordes das simulações já registradas.':'Nenhuma partida finalizada neste filtro.'):''}
 <section class='panel'><header class='panel-head'><h3>⚽ Maiores goleadas</h3><span class='muted small'>Diferença de gols no tempo normal</span></header><div class='stack-list'>
 ${blowouts.slice(0,6).map((m,i)=>`<div class='offer-row'><div><strong>${i+1}º • ${htmlEscape(club(m.home_club_id).name)} ${m.home_goals} × ${m.away_goals} ${htmlEscape(club(m.away_club_id).name)}</strong><small>${htmlEscape(tournaments.get(m.tournament_id)?.name||'Campeonato')} • ${htmlEscape(stageNames[m.stage]||m.stage)} • ${modeLabel(tournaments.get(m.tournament_id))}</small></div><span class='pill'>${m.margin} ${m.margin===1?'gol':'gols'} de diferença</span></div>`).join('')||notice('Nenhuma partida com vitória registrada neste filtro.')}
 </div></section>
 <div class='two-columns'><section class='panel'><header class='panel-head'><h3>🏆 Clubes mais vitoriosos</h3><small>Total de vitórias</small></header>${topClubs(victories,r=>r.v+' vitórias')}</section>
 <section class='panel'><header class='panel-head'><h3>🔥 Melhores ataques</h3><small>Média de gols marcados por jogo</small></header>${topClubs(offenses,r=>average(r.gf,r.j)+' gols/jogo')}</section></div>
 <section class='panel'><header class='panel-head'><h3>🛡️ Melhores defesas</h3><small>Menor média de gols sofridos por jogo</small></header>${topClubs(defenses,r=>average(r.ga,r.j)+' gols sofridos/jogo')}</section>
 <p class='muted small'>Escopo: partidas finalizadas de campeonatos ${modeName}, incluindo a Copa-Louça. As médias consideram apenas clubes com pelo menos uma partida. Resultados decididos por pênaltis não acrescentam gols nem vitórias nas estatísticas de tempo normal. Os recordes não alteram o ranking 5–3–2.</p>`;
}
function championsView(){
 const entries=data.tournaments.filter(t=>t.status==='concluido'&&(championsMode==='all'||(championsMode==='test'?t.is_test:!t.is_test))).map(t=>{
  const ms=data.matches.filter(m=>m.tournament_id===t.id);
  const final=ms.find(m=>m.stage==='final'&&m.status==='finalizada');
  const third=ms.find(m=>m.stage==='terceiro'&&m.status==='finalizada');
  const louca=ms.find(m=>m.stage==='louca'&&m.status==='finalizada');
  if(!final||!third||!louca||!winner(final)||!loser(final)||!winner(third)||!loser(louca))return null;
  return {t,champion:winner(final),runnerUp:loser(final),third: winner(third),dish:loser(louca),final,thirdMatch:third,dishMatch:louca};
 }).filter(Boolean).sort((a,b)=>String(b.t.event_date||b.t.created_at||'').localeCompare(String(a.t.event_date||a.t.created_at||'')));
 const specials=(data.special_cups||[]).filter(c=>c.status==='concluido'&&c.scores?.final?.winner&&c.scores?.final?.loser&&c.scores?.third?.winner&&c.scores?.louca?.loser&&championsMode!=='test');
 const specialCards=specials.map(c=>{
  const placementSpecial=(symbol,label,key)=>{
   const p=c.teams[key]||{name:'Indefinido',club:'Indefinido'};
   return '<div class="club-icon" style="flex:1;min-width:145px;max-width:none;padding:16px 8px;text-align:center"><div style="font-size:21px">'+symbol+'</div><div style="margin-top:7px"><strong>'+htmlEscape(label)+'</strong></div><div>'+htmlEscape(p.club)+'</div><small>'+htmlEscape(p.name)+'</small></div>';
  };
  return '<section class="panel"><header class="panel-head"><h3>🏆 '+htmlEscape(c.name)+'</h3><small>🏆 OFICIAL • '+fmt(c.event_date)+'</small></header><div class="panel-body"><div class="club-strip" style="gap:12px;flex-wrap:wrap;justify-content:center">'+placementSpecial('🥇','Campeão',c.scores.final.winner)+placementSpecial('🥈','Vice-campeão',c.scores.final.loser)+placementSpecial('🥉','3º lugar',c.scores.third.winner)+placementSpecial('🍽️','Perdedor da Copa-Louça',c.scores.louca.loser)+'</div><p class="muted small" style="margin-top:14px">Torneio especial — pontuação 5–3–2 contabilizada no ranking.</p></div></section>';
 }).join('');
 const officialCount=entries.filter(x=>!x.t.is_test).length+specials.length,testCount=entries.filter(x=>x.t.is_test).length;
 const buttons=[['official','🏆 Oficiais'],['test','🧪 Testes'],['all','Todas']].map(([mode,label])=>`<button type='button' class='button xsmall ${championsMode===mode?'gold':''}' data-action='championsMode' data-mode='${mode}' aria-pressed='${championsMode===mode}'>${label}</button>`).join('');
 const placement=(symbol,label,id)=>`<div class='club-icon' style='flex:1;min-width:145px;max-width:none;padding:16px 8px;text-align:center'><div style='font-size:21px'>${symbol}</div>${crest(id,'large')}<div style='margin-top:7px'><strong>${htmlEscape(label)}</strong></div><div>${htmlEscape(club(id).name)}</div><button type='button' class='button xsmall' data-action='clubHistory' data-id='${id}' style='margin-top:8px'>Ver histórico</button></div>`;
 const score=m=>`${htmlEscape(club(m.home_club_id).abbr||club(m.home_club_id).name)} ${m.home_goals} × ${m.away_goals} ${htmlEscape(club(m.away_club_id).abbr||club(m.away_club_id).name)}${m.home_pen!=null&&m.away_pen!=null?' • Pênaltis '+m.home_pen+'–'+m.away_pen:''}`;
 return `${sectionTitle('Mural de Campeões','Pódios, títulos e Copa-Louça de cada edição concluída da COPOLLGA.',`<button type='button' class='button gold' data-action='nav' data-page='ranking'>🏆 Ranking histórico</button>`)}
 <div class='button-row' role='group' aria-label='Filtrar mural de campeões' style='margin:0 0 18px'>${buttons}</div>
 ${statsTiles([[entries.length+specials.length,'Edições concluídas'],[officialCount,'Edições oficiais'],[testCount,'Edições de teste'],[entries.length+specials.length,'Pódios registrados']])}
 ${entries.map(({t,champion,runnerUp,third,dish,final,thirdMatch,dishMatch})=>`<section class='panel'><header class='panel-head'><h3>🏆 ${htmlEscape(t.name)}</h3><small>${modeLabel(t)} • ${fmt(t.event_date)}</small></header><div class='panel-body'>
 <div class='club-strip' style='gap:12px;flex-wrap:wrap;justify-content:center'>${placement('🥇','Campeão',champion)}${placement('🥈','Vice-campeão',runnerUp)}${placement('🥉','3º lugar',third)}${placement('🍽️','Perdedor da Copa-Louça',dish)}</div>
 <p class='muted small' style='margin-top:14px'>Final: ${score(final)} • 3º lugar: ${score(thirdMatch)} • Copa-Louça: ${score(dishMatch)}</p>
 </div></section>`).join('')}${specialCards}${entries.length+specials.length?'':notice(championsMode==='official'?'Nenhum campeonato oficial concluído com pódio completo. Consulte Testes para visualizar o mural da simulação já registrada.':'Nenhuma edição concluída com resultados completos neste filtro.')}
 <p class='muted small'>Os títulos oficiais são separados dos resultados de teste. O mural é gerado automaticamente a partir dos placares finalizados e não altera o ranking histórico nem os elencos.</p>`;
}
function compareView(){
 const clubs=data.clubs.slice().sort((a,b)=>a.name.localeCompare(b.name));
 if(clubs.length<2)return `${sectionTitle('Comparativo entre clubes','Desempenho e confrontos diretos.')}${notice('É necessário cadastrar pelo menos dois clubes para compará-los.')}`;
 if(!clubs.some(c=>c.id===compareClubA))compareClubA=clubs[0].id;
 if(!clubs.some(c=>c.id===compareClubB)||compareClubB===compareClubA)compareClubB=clubs.find(c=>c.id!==compareClubA).id;
 const a=club(compareClubA),b=club(compareClubB),{games,rows}=clubPerformance(compareMode);
 const ra=rows.find(r=>r.club.id===compareClubA),rb=rows.find(r=>r.club.id===compareClubB);
 const tournamentById=new Map(data.tournaments.map(t=>[t.id,t]));
 const meetings=games.filter(m=>(m.home_club_id===a.id&&m.away_club_id===b.id)||(m.home_club_id===b.id&&m.away_club_id===a.id)).sort((x,y)=>String(tournamentById.get(y.tournament_id)?.event_date||'').localeCompare(String(tournamentById.get(x.tournament_id)?.event_date||''))||Number(y.round_no||0)-Number(x.round_no||0));
 const h2h={a:0,e:0,b:0};
 for(const m of meetings){const ag=Number(m.home_club_id===a.id?m.home_goals:m.away_goals),bg=Number(m.home_club_id===b.id?m.home_goals:m.away_goals);if(ag>bg)h2h.a++;else if(bg>ag)h2h.b++;else h2h.e++;}
 const pick=(id,label,current,other)=>`<label class='select-label'>${label}<select id='${id}'>${clubs.filter(c=>c.id!==other).map(c=>`<option value='${c.id}' ${c.id===current?'selected':''}>${htmlEscape(c.name)}</option>`).join('')}</select></label>`;
 const filters=[['official','🏆 Oficiais'],['test','🧪 Testes'],['all','Todas']].map(([id,label])=>`<button type='button' class='button xsmall ${compareMode===id?'gold':''}' data-action='compareMode' data-mode='${id}' aria-pressed='${compareMode===id}'>${label}</button>`).join('');
 const metrics=[['Partidas',ra.j,rb.j],['Vitórias',ra.v,rb.v],['Empates',ra.e,rb.e],['Derrotas',ra.d,rb.d],['Gols marcados',ra.gf,rb.gf],['Gols sofridos',ra.ga,rb.ga],['Saldo de gols',ra.sg,rb.sg],['Aproveitamento',ra.j?ra.aproveitamento+'%':'—',rb.j?rb.aproveitamento+'%':'—']];
 return `${sectionTitle('Comparativo entre clubes','Coloque dois clubes lado a lado e compare o desempenho nas partidas finalizadas.')}
 <section class='panel'><div class='panel-body'><div class='button-row' style='margin-top:0'>${pick('compareClubA','Clube 1',a.id,b.id)}${pick('compareClubB','Clube 2',b.id,a.id)}</div><div class='button-row' role='group' aria-label='Filtrar tipo de campeonato' style='margin-top:15px'>${filters}</div></div></section>
 <div class='two-columns'><section class='panel'><div class='panel-body' style='text-align:center'>${crest(a.id,'large')}<h3 style='margin-top:10px'>${htmlEscape(a.name)}</h3><p class='muted small'>${ra.j} partidas finalizadas</p><button type='button' class='button xsmall' data-action='clubHistory' data-id='${a.id}' style='margin-top:12px'>Ver histórico</button></div></section>
 <section class='panel'><div class='panel-body' style='text-align:center'>${crest(b.id,'large')}<h3 style='margin-top:10px'>${htmlEscape(b.name)}</h3><p class='muted small'>${rb.j} partidas finalizadas</p><button type='button' class='button xsmall' data-action='clubHistory' data-id='${b.id}' style='margin-top:12px'>Ver histórico</button></div></section></div>
 <section class='panel'><header class='panel-head'><h3>📊 Desempenho geral</h3><span class='muted small'>${compareMode==='official'?'Campeonatos oficiais':compareMode==='test'?'Campeonatos de teste':'Oficiais + testes'}</span></header>
 <div class='table-overflow'><table><thead><tr><th>Indicador</th><th>${htmlEscape(a.name)}</th><th>${htmlEscape(b.name)}</th></tr></thead><tbody>${metrics.map(([title,left,right])=>`<tr><td>${htmlEscape(title)}</td><td><strong>${htmlEscape(left)}</strong></td><td><strong>${htmlEscape(right)}</strong></td></tr>`).join('')}</tbody></table></div></section>
 <section class='panel'><header class='panel-head'><h3>⚔️ Confrontos diretos</h3><span class='muted small'>${meetings.length} ${meetings.length===1?'encontro':'encontros'}</span></header>
 ${statsTiles([[h2h.a,'Vitórias de '+a.abbr],[h2h.e,'Empates'],[h2h.b,'Vitórias de '+b.abbr],[meetings.length,'Confrontos']])}
 <div class='stack-list'>${meetings.map(m=>{const t=tournamentById.get(m.tournament_id),pen=m.home_pen!=null&&m.away_pen!=null?` • Pênaltis: ${m.home_pen}–${m.away_pen}`:'';return `<div class='offer-row'><div><strong>${htmlEscape(club(m.home_club_id).name)} ${m.home_goals} × ${m.away_goals} ${htmlEscape(club(m.away_club_id).name)}</strong><small>${htmlEscape(t?.name||'Campeonato')} • ${htmlEscape(stageNames[m.stage]||m.stage)} • ${modeLabel(t)}${pen}</small></div></div>`;}).join('')||notice('Esses clubes ainda não se enfrentaram em partidas finalizadas neste filtro.')}</div></section>
 ${!ra.j&&!rb.j?notice(compareMode==='official'?'Ainda não existem partidas oficiais finalizadas para esses clubes. Selecione Testes para comparar as simulações.':'Os clubes selecionados ainda não possuem partidas finalizadas neste filtro.'):''}
 <p class='muted small'>Vitória = 3 pontos; empate = 1 ponto. Aproveitamento = pontos conquistados ÷ pontos possíveis. Empates decididos nos pênaltis são contabilizados como empates nesta comparação. A Copa-Louça está incluída nas partidas. Campeonatos de teste não alteram os recordes nem o ranking oficial.</p>`;
}
function rivalriesView(){
 const validTournaments=data.tournaments.filter(t=>rivalryMode==='all'||(rivalryMode==='test'?t.is_test:!t.is_test));
 const tournamentById=new Map(validTournaments.map(t=>[t.id,t]));
 const validClubs=new Set(data.clubs.map(c=>c.id));
 const played=data.matches.filter(m=>tournamentById.has(m.tournament_id)&&m.status==='finalizada'&&validClubs.has(m.home_club_id)&&validClubs.has(m.away_club_id)&&m.home_club_id!==m.away_club_id&&m.home_goals!=null&&m.away_goals!=null);
 const pairs=new Map();
 for(const m of played){
  const [a,b]=[m.home_club_id,m.away_club_id].sort();
  const key=a+'|'+b;
  if(!pairs.has(key))pairs.set(key,{a,b,meetings:[],winsA:0,winsB:0,draws:0,totalGoals:0});
  const p=pairs.get(key),ga=Number(m.home_club_id===a?m.home_goals:m.away_goals),gb=Number(m.home_club_id===b?m.home_goals:m.away_goals);
  p.meetings.push(m);p.totalGoals+=ga+gb;
  if(ga>gb)p.winsA++;else if(gb>ga)p.winsB++;else p.draws++;
 }
 const sortableDate=m=>String(tournamentById.get(m.tournament_id)?.event_date||tournamentById.get(m.tournament_id)?.created_at||'');
 const rivalries=[...pairs.values()].map(p=>{p.meetings.sort((m,n)=>sortableDate(n).localeCompare(sortableDate(m))||stageOrder.indexOf(n.stage)-stageOrder.indexOf(m.stage)||Number(n.round_no||0)-Number(m.round_no||0));return p;}).sort((p,q)=>q.meetings.length-p.meetings.length||Math.abs(p.winsA-p.winsB)-Math.abs(q.winsA-q.winsB)||q.totalGoals-p.totalGoals||club(p.a).name.localeCompare(club(q.a).name));
 const selectMode=[['official','🏆 Oficiais'],['test','🧪 Testes'],['all','Todas']].map(([mode,label])=>`<button type='button' class='button xsmall ${rivalryMode===mode?'gold':''}' data-action='rivalryMode' data-mode='${mode}' aria-pressed='${rivalryMode===mode}'>${label}</button>`).join('');
 const modeName=rivalryMode==='official'?'oficiais':rivalryMode==='test'?'de teste':'oficiais e de teste';
 return `${sectionTitle('Rivalidades da COPOLLGA','Os duelos que mais aconteceram na liga, com o retrospecto e o último encontro entre os clubes.')}
 <div class='button-row' role='group' aria-label='Filtrar rivalidades por competição' style='margin:0 0 18px'>${selectMode}</div>
 ${statsTiles([[played.length,'Jogos entre clubes'],[rivalries.length,'Duplas que se enfrentaram'],[rivalries[0]?rivalries[0].meetings.length:'—','Mais confrontos'],[played.reduce((total,m)=>total+Number(m.home_goals)+Number(m.away_goals),0),'Gols nos duelos']])}
 ${rivalries.map((r,i)=>{const last=r.meetings[0],lastCompetition=tournamentById.get(last.tournament_id);const pen=last.home_pen!=null&&last.away_pen!=null?` • Pênaltis ${last.home_pen}–${last.away_pen}`:'';
 return `<section class='panel'><header class='panel-head'><h3>⚔️ ${i+1}º • ${htmlEscape(club(r.a).name)} × ${htmlEscape(club(r.b).name)}</h3><span class='muted small'>${r.meetings.length} ${r.meetings.length===1?'confronto':'confrontos'}</span></header>
 <div class='panel-body'><div class='button-row' style='justify-content:space-between;gap:16px;margin-top:0;flex-wrap:wrap'><div>${team(r.a,true)} <strong>${r.winsA} vitória(s)</strong></div><strong>${r.draws} empate(s)</strong><div>${team(r.b,true)} <strong>${r.winsB} vitória(s)</strong></div></div>
 <p class='muted small' style='margin-top:12px'>Último duelo: <strong>${htmlEscape(club(last.home_club_id).name)} ${last.home_goals} × ${last.away_goals} ${htmlEscape(club(last.away_club_id).name)}</strong> • ${htmlEscape(lastCompetition?.name||'Campeonato')} • ${htmlEscape(stageNames[last.stage]||last.stage)}${pen}</p>
 <div class='button-row'><button class='button gold xsmall' type='button' data-action='viewRivalry' data-a='${r.a}' data-b='${r.b}'>Comparar estes clubes</button></div></div></section>`;}).join('')||notice(rivalryMode==='official'?'Ainda não há rivalidades registradas em campeonatos oficiais. Selecione Testes para consultar os duelos da simulação.':'Nenhum confronto finalizado foi encontrado neste filtro.')}
 <p class='muted small'>O retrospecto considera partidas finalizadas dos campeonatos ${modeName}, inclusive a Copa-Louça. Empates decididos nos pênaltis contam como empate no tempo normal. O filtro não altera as pontuações, os jogos ou o ranking oficial.</p>`;
}
function rankingStats(){return (data.unified_official_ranking||[]).map(r=>({club:data.clubs.find(c=>c.id===r.club_id)||{id:null,name:r.club_name,abbr:r.club_name},club_name:r.club_name,points:r.points||0,first:r.firsts||0,second:r.seconds||0,third:r.thirds||0,lavagens:r.dishes||0})).sort((a,b)=>b.points-a.points||b.first-a.first||a.club_name.localeCompare(b.club_name));}
function fameLeaders(rows,key){const valid=rows.filter(r=>Number.isFinite(Number(r[key]))&&Number(r[key])>0),max=Math.max(0,...valid.map(r=>Number(r[key])));return {value:max,rows:valid.filter(r=>Number(r[key])===max)};}
function fameStreak(months){
 let best=0,streak=0,previous=null,lastMonth=null,winners=new Set();
 for(const m of months.slice().sort((a,b)=>a.month-b.month)){
  streak=m.champion===previous&&m.month===lastMonth+1?streak+1:1;previous=m.champion;lastMonth=m.month;
  if(streak>best){best=streak;winners=new Set([m.champion]);}else if(streak===best)winners.add(m.champion);
 }
 return {value:best,rows:[...winners].map(name=>({name}))};
}
function fameCard(symbol,label,leader,unit,context,nameOf=r=>r.name){
 return '<article class="panel" style="margin:0"><div class="panel-body" style="text-align:center;padding:24px 14px"><div aria-hidden="true" style="font-size:32px">'+symbol+'</div><p class="muted small" style="margin:8px 0">'+htmlEscape(label)+'</p><h3 style="font-size:1.3rem;overflow-wrap:anywhere">'+htmlEscape(leader.rows.map(nameOf).join(' • ')||'Ainda sem registro')+'</h3><p style="font-size:1.75rem;font-weight:800;margin:10px 0;color:#eab308">'+htmlEscape(leader.rows.length?leader.value+' '+unit:'—')+'</p><small class="muted">'+htmlEscape(context)+'</small></div></article>';
}
let trophyScope='archive',trophySubject='';
const trophyKinds={first:{symbol:'🏆',label:'Campeão',plural:'Títulos',points:5,color:'#eab308'},second:{symbol:'🥈',label:'Vice-campeão',plural:'Vices',points:3,color:'#a3a3a3'},third:{symbol:'🥉',label:'3º lugar',plural:'Terceiros lugares',points:2,color:'#b77943'},dish:{symbol:'🍽️',label:'Campeão da Copa-Louça',plural:'Copa-Louça',points:0,color:'#94a3b8'}};
function trophyArchiveRows(h){
 const rows=[];
 for(const m of h.months)for(const [kind,name] of [['first',m.champion],['second',m.runnerUp],['third',m.third]])if(name)rows.push({kind,subject:name,edition:'Edição de '+String(m.month).padStart(2,'0')+'/2026',date:'2026-'+String(m.month).padStart(2,'0'),dateLabel:String(m.month).padStart(2,'0')+'/2026'});
 for(const m of h.louca)if(m.championOfLouca)rows.push({kind:'dish',subject:m.championOfLouca,edition:'Copa-Louça de '+String(m.month).padStart(2,'0')+'/2026',date:'2026-'+String(m.month).padStart(2,'0'),dateLabel:String(m.month).padStart(2,'0')+'/2026'});
 return rows;
}
function trophySpecialRows(cups){
 const rows=[];
 for(const cup of cups.filter(x=>x.status==='concluido'&&!x.is_test)){
  const placements=[['first',cup.scores?.final?.winner],['second',cup.scores?.final?.loser],['third',cup.scores?.third?.winner],['dish',cup.scores?.louca?.loser]];
  if(placements.some(([,slot])=>!slot||!cup.teams?.[slot])||new Set(placements.map(x=>x[1])).size!==4)continue;
  for(const [kind,slot] of placements){const t=cup.teams[slot];if(t.name)rows.push({kind,subject:t.name,club:t.club,edition:cup.name,date:cup.event_date,dateLabel:fmt(cup.event_date)});}
 }
 return rows;
}
function trophyClubRows(tournaments,matches){
 const rows=[];
 for(const t of tournaments.filter(x=>x.status==='concluido'&&!x.is_test)){
  const ms=matches.filter(x=>x.tournament_id===t.id&&x.status==='finalizada'),final=ms.find(x=>x.stage==='final'),third=ms.find(x=>x.stage==='terceiro'),dish=ms.find(x=>x.stage==='louca');
  const placements=[['first',winner(final)],['second',loser(final)],['third',winner(third)],['dish',loser(dish)]];
  if(placements.some(([,id])=>!id)||new Set(placements.map(x=>x[1])).size!==4)continue;
  for(const [kind,id] of placements)rows.push({kind,subject:id,edition:t.name,date:t.event_date,dateLabel:fmt(t.event_date)});
 }
 return rows;
}
function trophySummary(rows){
 const counts={first:0,second:0,third:0,dish:0};for(const row of rows)if(Object.prototype.hasOwnProperty.call(counts,row.kind))counts[row.kind]++;
 return {...counts,points:5*counts.first+3*counts.second+2*counts.third,podiums:counts.first+counts.second+counts.third};
}
function trophyGalleryView(){
 const h=HISTORICO_2026,scopeOptions=[['archive','Técnicos • arquivo 2026'],['special','Técnicos • torneios especiais'],['club','Clubes • torneios tradicionais']];
 if(!scopeOptions.some(([id])=>id===trophyScope))trophyScope='archive';
 const all=trophyScope==='archive'?trophyArchiveRows(h):trophyScope==='special'?trophySpecialRows(data.special_cups||[]):trophyClubRows(data.tournaments||[],data.matches||[]);
 const names=trophyScope==='archive'?h.scores.map(x=>x.name):trophyScope==='special'?[...new Set((data.special_cups||[]).filter(x=>x.status==='concluido'&&!x.is_test).flatMap(c=>Object.values(c.teams||{}).map(t=>t?.name).filter(Boolean)))]:data.clubs.map(x=>x.id);
 const label=id=>trophyScope==='club'?club(id).name:id;
 const subjects=[...new Set(names)].sort((a,b)=>label(a).localeCompare(label(b),'pt-BR'));
 if(!subjects.includes(trophySubject))trophySubject=trophyScope==='archive'&&subjects.includes('Marlon')?'Marlon':subjects[0]||'';
 const rows=all.filter(x=>x.subject===trophySubject).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))||Object.keys(trophyKinds).indexOf(a.kind)-Object.keys(trophyKinds).indexOf(b.kind)),counts=trophySummary(rows);
 const scopeText=trophyScope==='archive'?'Pódios de janeiro a novembro de 2026; Copa-Louça de julho a novembro.':trophyScope==='special'?'Conquistas vinculadas ao nome gravado na edição concluída, inclusive o Encerramento 2026.':'Conquistas por clube nas edições tradicionais concluídas; não atribuídas ao técnico atual.';
 const controls='<section class="panel"><div class="panel-body"><div class="form-grid"><label>Acervo<select id="trophyScope">'+scopeOptions.map(([id,l])=>'<option value="'+id+'" '+(id===trophyScope?'selected':'')+'>'+htmlEscape(l)+'</option>').join('')+'</select></label><label>'+ (trophyScope==='club'?'Clube':'Técnico')+'<select id="trophySubject">'+subjects.map(id=>'<option value="'+htmlEscape(id)+'" '+(id===trophySubject?'selected':'')+'>'+htmlEscape(label(id))+'</option>').join('')+'</select></label></div><p class="muted small">'+htmlEscape(scopeText)+'</p></div></section>';
 const profile=trophySubject?'<section class="panel"><div class="panel-body" style="text-align:center;padding:25px 16px;background:linear-gradient(135deg,rgba(234,179,8,.12),transparent)">'+(trophyScope==='club'?crest(trophySubject,'large'):'<img src="'+htmlEscape(logo)+'" alt="Emblema da COPOLLGA" style="width:72px;height:72px;object-fit:contain">')+'<h2 style="margin:10px 0">'+htmlEscape(label(trophySubject))+'</h2><p class="muted small">Galeria de conquistas • '+htmlEscape(scopeOptions.find(x=>x[0]===trophyScope)[1])+'</p></div></section>':'';
 const tiles='<div class="two-columns">'+Object.entries(trophyKinds).map(([kind,k])=>'<section class="panel"><div class="panel-body" style="text-align:center;padding:20px 10px"><div style="font-size:32px" aria-hidden="true">'+k.symbol+'</div><h3 style="margin:8px 0;font-size:1.6rem;color:'+k.color+'">'+counts[kind]+'</h3><p class="muted small">'+htmlEscape(k.plural)+'</p></div></section>').join('')+'</div>';
 const timeline='<section class="panel"><header class="panel-head"><h3>Conquistas por edição</h3><span class="muted small">'+rows.length+' registros</span></header><div class="stack-list">'+rows.map(x=>'<div class="offer-row"><div><strong>'+trophyKinds[x.kind].symbol+' '+htmlEscape(trophyKinds[x.kind].label)+'</strong><small>'+htmlEscape(x.edition)+(x.club?' • '+htmlEscape(x.club):'')+' • '+htmlEscape(x.dateLabel)+'</small></div><span class="pill">'+(trophyKinds[x.kind].points?'+'+trophyKinds[x.kind].points+' pts':'Sem pontos')+'</span></div>').join('')+'</div>'+(rows.length?'':notice('Nenhuma conquista registrada neste acervo para a seleção.'))+'</section>';
 return sectionTitle('Galeria de Troféus','Cada conquista tem uma história.', '<button type="button" class="button gold" data-action="nav" data-page="hallOfFame">Hall da Fama</button>')+controls+profile+(trophySubject?tiles+statsTiles([[counts.podiums,'Pódios'],[counts.points,'Pontos 5–3–2']])+timeline:notice('Ainda não há participantes cadastrados neste acervo.'))+'<p class="muted small">Os acervos são independentes: não somamos nomes semelhantes ou conquistas dos clubes aos técnicos. Copa-Louça não pontua. Testes são excluídos. Ausência de registro não significa ausência de conquista; os dados de 2022 a 2025 ainda não estão consolidados.</p>';
}
let awardScope='archive',awardYear='';
function awardDishCounts(rows){
 const counts=new Map();for(const row of rows){if(row.kind!=='dish'||!row.subject)continue;counts.set(row.subject,(counts.get(row.subject)||0)+1);}
 return [...counts.entries()].map(([name,dishes])=>({name,dishes})).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
}
function awardArchive(h){
 const mata=h.mataStats.filter(p=>p.games>0&&p.name!==h.guest?.name);
 const biggest=h.highlights.find(x=>x.startsWith('Maior goleada:'));
 const leaders=fameLeaders(mata,'wins');
 return [
 ['🏆','Técnico destaque',fameLeaders(h.scores,'points'),'pontos','Critério: maior pontuação 5–3–2 de janeiro a novembro.'],
 ['⚽','Chuteira de Ouro',fameLeaders(h.scorers,'goals'),'gols','Critério: gols atribuídos de julho a novembro; 54 gols não identificados.'],
 ['🔥','Reinado',fameStreak(h.months),'títulos seguidos','Critério: maior sequência de edições mensais conquistadas.'],
 ['⚔️','Rei do mata-mata',leaders,'vitórias','Critério: maior número de vitórias eliminatórias registradas de julho a novembro, sem Copa-Louça.'],
 ['👑','Colecionador de títulos',fameLeaders(h.scores,'titles'),'títulos','Critério: total de campeonatos conquistados de janeiro a novembro.'],
 ['🍽️','Detergente de Ouro',fameLeaders(awardDishCounts(trophyArchiveRows(h)),'dishes'),'Copa-Louça','Critério: mais derrotas na Copa-Louça registrada de julho a novembro; empates compartilham o prêmio.'],
 ...(biggest?[['💥','Maior goleada registrada',{rows:[{name:biggest.replace(/^Maior goleada:\s*/, '').replace(/\.$/,'')}],value:''},'','Destaque documentado no arquivo consolidado de janeiro a novembro.']]:[])
 ];
}
function awardCard(item){
 const [symbol,title,leader,unit,criterion]=item,names=leader.rows.map(x=>x.name);
 const tie=names.length>1;
 return '<article class="panel" style="margin:0"><div class="panel-body" style="text-align:center;padding:22px 12px"><div aria-hidden="true" style="font-size:34px">'+symbol+'</div><p class="muted small" style="margin:8px 0">'+htmlEscape(title)+'</p><h3 style="font-size:1.25rem;overflow-wrap:anywhere">'+htmlEscape(names.join(' • ')||'Sem registro')+'</h3>'+(names.length&&leader.value!==''?'<p style="font-size:1.6rem;font-weight:800;color:#eab308;margin:10px 0">'+htmlEscape(leader.value+' '+unit)+'</p>':'')+(tie?'<p class="muted small">Premiação compartilhada • '+names.length+' empatados</p>':'')+'<p class="muted small">'+htmlEscape(criterion)+'</p></div></article>';
}
function awardSpecial(cup){
 const row=(kind,label,symbol,unit)=>[symbol,label,{rows:trophySpecialRows([cup]).filter(x=>x.kind===kind).map(x=>({name:x.subject+(x.club?' • '+x.club:'')})),value:1},unit,'Resultado oficial registrado na própria edição.'];
 const leaders=fameLeaders(specialCupScorerStats(cup),'goals');
 return [row('first','Campeão da edição','🏆','título'),row('second','Vice-campeão','🥈','medalha'),row('third','Terceiro lugar','🥉','medalha'),['⚽','Chuteira de Ouro',{...leaders,rows:leaders.rows.map(x=>({name:x.name+' • '+x.club}))},'gols','Gols atribuídos na edição; exclui gols contra e Copa-Louça.'],row('dish','Detergente de Ouro','🍽️','Copa-Louça')];
}
function awardClubYear(rows,year,clubName){
 const groups=new Map();for(const x of rows.filter(x=>String(x.date||'').slice(0,4)===year)){if(!groups.has(x.subject))groups.set(x.subject,[]);groups.get(x.subject).push(x);}
 const summary=[...groups].map(([id,items])=>({name:clubName(id),...trophySummary(items)}));
 return [['🏆','Clube destaque',fameLeaders(summary,'points'),'pontos','Critério: maior pontuação 5–3–2 nas edições tradicionais concluídas do ano.'],['👑','Colecionador de títulos',fameLeaders(summary,'first'),'títulos','Critério: maior número de títulos tradicionais oficiais.'],['🎖️','Mais pódios',fameLeaders(summary,'podiums'),'pódios','Critério: total de primeiros, segundos e terceiros lugares.'],['🍽️','Detergente de Ouro',fameLeaders(summary,'dish'),'Copa-Louça','Critério: maior número de derrotas registradas na Copa-Louça.']];
}
function awardsView(){
 const h=HISTORICO_2026,clubRows=trophyClubRows(data.tournaments||[],data.matches||[]),years=[...new Set(clubRows.map(x=>String(x.date||'').slice(0,4)).filter(x=>/^\d{4}$/.test(x)))].sort().reverse();
 const specials=(data.special_cups||[]).filter(x=>x.status==='concluido'&&!x.is_test&&trophySpecialRows([x]).length===4).slice().sort((a,b)=>String(b.event_date||'').localeCompare(String(a.event_date||'')));
 if(!['archive','special','club'].includes(awardScope))awardScope='archive';
 if(!years.includes(awardYear))awardYear=years[0]||'';
 const options=[['archive','Retrospectiva 2026 (jan–nov)'],['special','Premiações de torneios especiais'],['club','Premiações anuais por clube']];
 const controls='<section class="panel"><div class="panel-body"><label>Acervo de premiação<select id="awardScope">'+options.map(([id,label])=>'<option value="'+id+'" '+(awardScope===id?'selected':'')+'>'+htmlEscape(label)+'</option>').join('')+'</select></label>'+(awardScope==='club'&&years.length?'<label>Ano<select id="awardYear">'+years.map(y=>'<option value="'+y+'" '+(y===awardYear?'selected':'')+'>'+y+'</option>').join('')+'</select></label>':'')+'</div></section>';
 const grid=items=>'<div class="two-columns">'+items.map(awardCard).join('')+'</div>';
 const section=(title,description)=>'<section class="panel"><header class="panel-head"><h3>'+htmlEscape(title)+'</h3></header><div class="panel-body"><p class="muted small">'+htmlEscape(description)+'</p></div></section>';
 let content='';
 if(awardScope==='archive')content=section('Retrospectiva de 2026','Janeiro a novembro de 2026. Artilharia e mata-mata disponíveis de julho a novembro. Premiações calculadas a partir do arquivo consolidado, não de toda a temporada.')+grid(awardArchive(h));
 else if(awardScope==='special')content=specials.map(c=>section(c.name,'Edição oficial concluída • '+fmt(c.event_date))+grid(awardSpecial(c))).join('')||notice('Ainda não existem torneios especiais oficiais com pódio completo.');
 else content=awardYear?section('Premiações dos clubes • '+awardYear,'Somente torneios tradicionais oficiais concluídos no ano. Não inclui o arquivo histórico nem os torneios especiais. Resultados atualizados conforme novas edições.')+grid(awardClubYear(clubRows,awardYear,id=>club(id).name)):notice('Nenhum torneio tradicional oficial concluído com data e pódio completos.');
 return sectionTitle('COPOLLGA Awards','A Noite das Lendas • premiações calculadas pelos registros disponíveis')+
 '<section class="panel"><div class="panel-body" style="text-align:center;padding:30px 16px;background:linear-gradient(135deg,rgba(234,179,8,.16),transparent)"><img src="'+htmlEscape(logo)+'" alt="Emblema COPOLLGA" style="width:80px;height:80px;object-fit:contain"><h2 style="margin:12px 0;color:#eab308">COPOLLGA AWARDS</h2><p>A Noite das Lendas</p><small class="muted">Troféus, recordes e o inesquecível Detergente de Ouro.</small></div></section>'+controls+content+
 '<p class="muted small">Empates permanecem compartilhados. Não há votação, desempate inventado ou pontos adicionais. As premiações são informativas, calculadas pelos registros existentes; ainda não há homologação permanente de prêmios anuais. Acervos separados para evitar duplicidade e atribuições incorretas.</p><div class="button-row"><button type="button" class="button" data-action="nav" data-page="hallOfFame">Hall da Fama</button><button type="button" class="button" data-action="nav" data-page="trophyGallery">Galeria de Troféus</button></div>';
}
function hallOfFameView(){
 const h=HISTORICO_2026,official=rankingStats(),scores=h.scores,scorers=h.scorers,people=h.stats.filter(p=>!p.guest);
 const archiveCards=[fameCard('🏆','Maior campeão',fameLeaders(scores,'titles'),'títulos','Janeiro a novembro de 2026'),fameCard('🥇','Líder anual 5–3–2',fameLeaders(scores,'points'),'pontos','Janeiro a novembro de 2026'),fameCard('🔥','Maior sequência de títulos',fameStreak(h.months),'edições','Edições mensais consecutivas'),fameCard('⚽','Artilheiro do arquivo',fameLeaders(scorers,'goals'),'gols','Julho a novembro de 2026'),fameCard('🎖️','Mais pódios',fameLeaders(scores,'podiums'),'pódios','Janeiro a novembro de 2026'),fameCard('⭐','Mais vitórias',fameLeaders(people,'wins'),'vitórias','Partidas registradas de janeiro a novembro')].join('');
 const clubName=r=>r.club_name;
 const liveCards=[fameCard('🏆','Mais títulos no aplicativo',fameLeaders(official,'first'),'títulos','Torneios oficiais do aplicativo',clubName),fameCard('🥇','Maior pontuação no aplicativo',fameLeaders(official,'points'),'pontos','Ranking oficial 5–3–2',clubName)].join('');
 const louca=h.louca.map(x=>'<tr><td>'+String(x.month).padStart(2,'0')+'/2026</td><td>'+htmlEscape(x.championOfLouca)+'</td><td>'+htmlEscape(x.escaped)+'</td></tr>').join('');
 const special=(data.special_cups||[]).filter(x=>x.status==='concluido'&&x.is_test!==true&&x.scores?.final?.winner&&x.scores?.final?.loser&&x.scores?.third?.winner&&x.scores?.louca?.loser);
 const specialCards=special.slice().sort((a,b)=>String(b.event_date||'').localeCompare(String(a.event_date||''))).map(c=>{
  const teamName=slot=>{const t=c.teams?.[slot];return t?htmlEscape(t.name||'—')+' • '+htmlEscape(t.club||'—'):'Indefinido';};
  const leaders=fameLeaders(specialCupScorerStats(c),'goals');
  return '<section class="panel"><header class="panel-head"><h3>🏆 '+htmlEscape(c.name)+'</h3><small>'+htmlEscape(fmt(c.event_date))+'</small></header><div class="panel-body"><div class="stack-list">'+[['🥇 Campeão',c.scores.final.winner],['🥈 Vice-campeão',c.scores.final.loser],['🥉 Terceiro',c.scores.third.winner],['🍽️ Copa-Louça',c.scores.louca.loser]].map(([label,slot])=>'<div class="offer-row"><strong>'+label+'</strong><span>'+teamName(slot)+'</span></div>').join('')+'<div class="offer-row"><strong>⚽ Artilharia da edição</strong><span>'+htmlEscape(leaders.rows.length?leaders.rows.map(r=>r.name+' ('+r.club+')').join(' • ')+' — '+leaders.value+' gols':'Sem registros de artilharia')+'</span></div></div><p class="muted small">Artilharia sem gols contra e sem Copa-Louça, conforme os gols atribuídos no torneio.</p></div></section>';
 }).join('');
 return sectionTitle('Hall da Fama COPOLLGA','Desde 2022 • conquistas, recordes e memórias da liga')+
 '<section class="panel"><div class="panel-body" style="text-align:center;padding:28px 16px;background:linear-gradient(135deg,rgba(234,179,8,.12),transparent)"><img src="'+htmlEscape(logo)+'" alt="Emblema da COPOLLGA" style="width:88px;height:88px;object-fit:contain"><h2 style="margin:12px 0">HALL DA FAMA</h2><p>Os campeões merecem a eternidade. Os lanternas, detergente.</p><small class="muted">Fundada em 2022 • acervo disponível de 2026 em diante</small></div></section>'+
 '<section class="panel"><header class="panel-head"><h3>Arquivo histórico • Janeiro a novembro de 2026</h3><button type="button" class="button xsmall" data-action="nav" data-page="archive2026">Ver arquivo</button></header><div class="panel-body">'+statsTiles([[h.months.length,'Edições registradas'],[h.totalGames,'Partidas registradas'],[h.totalGoals,'Gols registrados']])+'<p class="muted small">Fonte: arquivo consolidado 2026. Artilharia disponível apenas de julho a novembro; 54 gols sem autor identificado. Não é um ranking completo desde 2022.</p></div></section><div class="two-columns">'+archiveCards+'</div>'+
 '<section class="panel"><header class="panel-head"><h3>🍽️ Memorial da Copa-Louça</h3><small>Julho a novembro de 2026</small></header><div class="table-overflow"><table><thead><tr><th>Edição</th><th>Campeão da Louça</th><th>Escapou</th></tr></thead><tbody>'+louca+'</tbody></table></div><div class="panel-body"><p class="muted small">O campeão da Louça é quem perdeu. Sem pontos no ranking.</p></div></section>'+
 '<section class="panel"><header class="panel-head"><h3>Conquistas oficiais no aplicativo</h3><button type="button" class="button xsmall" data-action="nav" data-page="ranking">Ranking Geral</button></header><div class="panel-body"><p class="muted small">Registros por clube, separados do arquivo de técnicos de janeiro a novembro. Testes não pontuam.</p></div></section><div class="two-columns">'+liveCards+'</div>'+specialCards+
 '<div class="button-row"><button type="button" class="button" data-action="nav" data-page="champions">Mural de Campeões</button><button type="button" class="button" data-action="nav" data-page="records">Recordes</button></div><p class="muted small">Os registros de 2022 a 2025 ainda não estão consolidados neste acervo. O Hall da Fama é uma vitrine dos dados disponíveis e não modifica resultados ou pontuações.</p>';
}
function rankingView(){const regular=data.tournaments.filter(t=>t.status==='concluido'&&!t.is_test).length;const special=(data.special_cups||[]).filter(t=>t.status==='concluido'&&t.scores?.final?.winner&&t.scores?.final?.loser&&t.scores?.third?.winner&&t.scores?.louca?.loser).length;return `${sectionTitle('Ranking geral COPOLLGA','Campeão +5, vice +3 e terceiro +2. Torneios especiais pontuam somente após conclusão oficial.',`<button type="button" class="button gold" data-action="nav" data-page="champions">🏅 Mural de Campeões</button>`)}
${statsTiles([['+5','Campeão'],['+3','Vice-campeão'],['+2','Terceiro lugar'],[regular+special,'Campeonatos oficiais concluídos']])}
<section class="panel"><header class="panel-head"><h3>Ranking histórico</h3></header><div class="table-overflow"><table><thead><tr><th>#</th><th>Clube</th><th>Pontos</th><th>🥇</th><th>🥈</th><th>🥉</th><th>🍽️</th></tr></thead><tbody>${rankingStats().map((x,i)=>`<tr><td>${i+1}º</td><td>${x.club.id?team(x.club.id,true):'<strong>'+htmlEscape(x.club_name)+'</strong>'}</td><td><b>${x.points}</b></td><td>${x.first}</td><td>${x.second}</td><td>${x.third}</td><td>${x.lavagens}</td></tr>`).join('')}</tbody></table></div></section><p class="muted small">Milan e FC Basel possuem registros independentes. Não há transferência automática dos pontos entre eles.</p>`;}
function transferWindow(){return data.transfer_window?.[0]||null;}
function transferWindowOpen(w=transferWindow(),now=Date.now()){return !!w&&(w.mode==='open'||(w.mode==='scheduled'&&Number.isFinite(Date.parse(w.opens_at))&&Number.isFinite(Date.parse(w.closes_at))&&now>=Date.parse(w.opens_at)&&now<Date.parse(w.closes_at)));}
function transferWindowDate(value){return value?new Date(value).toLocaleString('pt-BR',{timeZone:'America/Araguaina',dateStyle:'short',timeStyle:'short'}):'—';}
function transferWindowLocal(value){if(!value)return '';const ms=Date.parse(value);return Number.isFinite(ms)?new Date(ms-3*3600000).toISOString().slice(0,16):'';}
function transferWindowPanel(){
 const w=transferWindow(),open=transferWindowOpen(w);
 const status=!w?'Indisponível':open?'Aberta':'Fechada';
 const timing=w?.mode==='scheduled'?'<p class="muted small">Abertura: '+htmlEscape(transferWindowDate(w.opens_at))+' • Encerramento: '+htmlEscape(transferWindowDate(w.closes_at))+' • Horário de Palmas (UTC−3)</p>':'';
 const control=isAdmin()&&w?'<form id="transferWindowForm" style="margin-top:16px"><label>Modo<select name="mode">'+[['open','Aberta manualmente'],['closed','Fechada manualmente'],['scheduled','Programada']].map(([v,l])=>'<option value="'+v+'" '+(w.mode===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label><div class="form-grid"><label>Abertura (horário de Palmas)<input type="datetime-local" name="opens" value="'+htmlEscape(transferWindowLocal(w.opens_at))+'"></label><label>Encerramento (horário de Palmas)<input type="datetime-local" name="closes" value="'+htmlEscape(transferWindowLocal(w.closes_at))+'"></label></div><p class="muted small">Datas são obrigatórias apenas no modo programado. Ao fechar, propostas existentes ficam preservadas; recusas continuam permitidas.</p><button type="submit" class="button gold">Salvar janela</button></form>':'';
 return '<section class="panel"><header class="panel-head"><h3>Janela de transferências</h3><strong style="color:'+(open?'#4ade80':'#f87171')+'">'+status+'</strong></header><div class="panel-body">'+(open?'Negociações liberadas.':'Novas propostas, aceites e homologações indisponíveis.')+timing+control+'</div></section>';
}
async function saveTransferWindow(form){
 if(!isAdmin())return inform('Somente administração.','error');
 const mode=form.elements.mode.value;
 if(!['open','closed','scheduled'].includes(mode))return inform('Modo inválido.','error');
 const start=form.elements.opens.value,end=form.elements.closes.value;
 const opens=mode==='scheduled'&&start?start+':00-03:00':null,closes=mode==='scheduled'&&end?end+':00-03:00':null;
 if(mode==='scheduled'&&(!opens||!closes||!Number.isFinite(Date.parse(opens))||!Number.isFinite(Date.parse(closes))||Date.parse(opens)>=Date.parse(closes)))return inform('Informe datas válidas: encerramento posterior à abertura.','error');
 if(!confirm('Salvar a configuração da janela de transferências?'))return;
 await request(()=>sb.from('transfer_window').update({mode,opens_at:opens,closes_at:closes,updated_at:new Date().toISOString()}).eq('id',1).select('id').single(),'Janela de transferências atualizada.');
}
function offersView(){const mine=myClubs(),available=activeClubs();if(!offerFrom||!available.some(c=>c.id===offerFrom)||(!isAdmin()&&!mine.some(c=>c.id===offerFrom)))offerFrom=isAdmin()?available[0]?.id:mine[0]?.id; if(!offerTo||offerTo===offerFrom||!available.some(c=>c.id===offerTo))offerTo=available.find(c=>c.id!==offerFrom)?.id;
 const source=activePlayers().filter(p=>p.club_id===offerFrom);const target=activePlayers().filter(p=>p.club_id===offerTo);

 const officialOffers=data.transfer_offers.filter(o=>!o.is_test);
 const offerStatuses=[
  ['all','Todas'],['pendente','Aguardando resposta'],['aceita','Aguardando homologação'],
  ['homologada','Homologadas'],['recusada','Recusadas']
 ];
 const countStatus=status=>officialOffers.filter(o=>o.status===status).length;
 const offerOverview=statsTiles([
  [countStatus('pendente'),'Aguardando resposta'],
  [countStatus('aceita'),'Aguardando homologação'],
  [countStatus('homologada'),'Homologadas'],
  [countStatus('recusada'),'Recusadas']
 ]);
 const offerFilters='<div class="button-row" role="group" aria-label="Filtrar negociações" style="margin:0 0 14px">'+offerStatuses.map(([status,label])=>
  '<button type="button" class="button xsmall '+(offerStatusFilter===status?'gold':'')+'" data-action="offerFilter" data-status="'+status+'" aria-pressed="'+(offerStatusFilter===status)+'">'+label+' ('+(status==='all'?officialOffers.length:countStatus(status))+')</button>'
 ).join('')+'</div>';
 const adminPendingNotice=isAdmin()&&countStatus('aceita')>0
  ?notice('Atenção: '+countStatus('aceita')+' proposta(s) aceita(s) aguardam sua homologação. Confira os detalhes antes de movimentar os elencos.')
  :'';
 const offersWithoutCoach=officialOffers.filter(o=>o.status==='pendente'&&!club(o.to_club_id).coach_id);
 const unassignedClubNotice=isAdmin()&&offersWithoutCoach.length
  ?notice('Atenção: '+offersWithoutCoach.length+' proposta(s) pendente(s) têm clube destinatário sem técnico vinculado. A administração pode responder, mas recomendamos atribuir o técnico antes.')
  :'';
 const proposalForm=canSendOffer()&&transferWindowOpen()?`<section class="panel"><header class="panel-head"><h3>Nova proposta</h3></header><form id="newOfferForm" class="panel-body"><div class="form-grid"><label>Seu clube <select id="offerFrom" name="from" ${isAdmin()?'':'disabled'}>${(isAdmin()?available:mine).map(c=>`<option value="${c.id}" ${c.id===offerFrom?'selected':''}>${htmlEscape(c.name)}</option>`).join('')}</select></label><label>Clube destinatário<select id="offerTo" name="to">${available.filter(c=>c.id!==offerFrom).map(c=>`<option value="${c.id}" ${c.id===offerTo?'selected':''}>${htmlEscape(c.name)}</option>`).join('')}</select></label><label>Jogador oferecido<select name="player" required>${source.map(p=>`<option value="${p.id}">${htmlEscape(p.name)}</option>`).join('')}</select></label><label>Jogador recebido (opcional para troca)<select name="swap"><option value="">Sem troca — transferência direta</option>${target.map(p=>`<option value="${p.id}">${htmlEscape(p.name)}</option>`).join('')}</select></label></div><button class="button gold" type="submit">Enviar proposta</button><p class="muted small">A proposta só altera os elencos após aceite do clube destinatário e homologação da administração.</p></form></section>`:'';
 return `${sectionTitle('Mercado de transferências','Técnico envia → destinatário responde → administração homologa.')}${transferWindowPanel()}${offerOverview}${adminPendingNotice}${unassignedClubNotice}${proposalForm}<section class="panel"><header class="panel-head"><h3>Negociações por situação</h3><span class="muted small">${officialOffers.length} no total</span></header><div class="panel-body">${offerFilters}<p class="muted small">Os elencos só mudam depois da homologação pela administração.</p></div><div class="stack-list">${officialOffers.filter(o=>offerStatusFilter==='all'||o.status===offerStatusFilter).slice().sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(o=>{const receiver=myClubs().some(c=>c.id===o.to_club_id);return `<div class="offer-row"><div><strong>${htmlEscape(player(o.player_id).name)}</strong> ${o.swap_player_id?`⇄ <strong>${htmlEscape(player(o.swap_player_id).name)}</strong>`:'→ transferência'}<small>${htmlEscape(club(o.from_club_id).name)} → ${htmlEscape(club(o.to_club_id).name)} • ${new Date(o.created_at).toLocaleDateString('pt-BR')}</small></div><div class="button-row">${badge(o.status)}${o.status==='pendente'&&(receiver||isAdmin())?`${transferWindowOpen()?`<button class="button xsmall" data-action="respondOffer" data-id="${o.id}" data-accept="true">Aceitar</button>`:''}<button class="button xsmall" data-action="respondOffer" data-id="${o.id}" data-accept="false">Recusar</button>`:''}${o.status==='aceita'&&isAdmin()&&transferWindowOpen()?`<button class="button gold xsmall" data-action="approveOffer" data-id="${o.id}">Homologar</button>`:''}</div></div>`}).join('')||notice(offerStatusFilter==='all'?'Nenhuma transferência proposta.':'Nenhuma negociação nesta situação.')}</div></section>`;}
function rulesView(){return `${sectionTitle('Regulamento Oficial da COPOLLGA','Regras dos campeonatos, das classificações e do mercado de transferências da liga PES 2011.')}
 ${notice('Este regulamento descreve as regras atualmente aplicadas pela COPOLLGA 6.0. Competições marcadas como TESTE não pontuam no ranking oficial.')}
 <section class='panel'><header class='panel-head'><h3>1. Participação e tipos de campeonato</h3></header><div class='panel-body'>
 <p>Cada edição reúne de <strong>4 a 10 clubes</strong>, distribuídos em dois grupos (A e B). O administrador cria a competição, seleciona os participantes e gera automaticamente os confrontos.</p>
 <p><strong>Oficial:</strong> seus resultados entram no ranking histórico quando a edição é concluída. <strong>Teste:</strong> serve para simulações e não altera a pontuação oficial.</p>
 </div></section>
 <section class='panel'><header class='panel-head'><h3>2. Fase de grupos e classificação</h3></header><div class='panel-body'>
 <p>Os clubes enfrentam os adversários do próprio grupo em <strong>turno único</strong>, sem partidas de volta. A pontuação é: <strong>vitória = 3 pontos; empate = 1 ponto; derrota = 0 ponto.</strong></p>
 <p>Os critérios de desempate, nesta ordem, são: <strong>saldo de gols, gols marcados, número de vitórias e ordem alfabética do nome do clube</strong>.</p>
 <p>Os placares e a classificação são calculados a partir das partidas finalizadas.</p>
 </div></section>
 <section class='panel'><header class='panel-head'><h3>3. Playoffs e semifinais</h3></header><div class='panel-body'>
 <p><strong>Edições com 6 a 10 clubes:</strong> os primeiros colocados dos grupos A e B avançam diretamente às semifinais. O 2º colocado do grupo A enfrenta o 3º do grupo B; o 2º do grupo B enfrenta o 3º do grupo A. Os vencedores dos playoffs completam as semifinais.</p>
 <p><strong>Edições com 4 ou 5 clubes:</strong> não há playoffs. As semifinais são diretas: 1º do grupo A × 2º do grupo B e 1º do grupo B × 2º do grupo A.</p>
 </div></section>
 <section class='panel'><header class='panel-head'><h3>4. Finais, pênaltis e Copa-Louça</h3></header><div class='panel-body'>
 <p>Os vencedores das semifinais disputam a <strong>final</strong>. Os perdedores disputam o <strong>3º lugar</strong>. No mata-mata, um empate no tempo normal deve ser decidido pelos <strong>pênaltis informados no placar</strong>, para definir vencedor e perdedor.</p>
 <p>A <strong>Copa-Louça</strong> é disputada entre os últimos colocados dos grupos A e B. <strong>Quem perde a Copa-Louça lava a louça comum.</strong> O resultado também é registrado no histórico de lavagens.</p>
 <p>Para concluir o campeonato no sistema, é necessário finalizar a final, a disputa do 3º lugar e a Copa-Louça.</p>
 </div></section>
 <section class='panel'><header class='panel-head'><h3>5. Ranking histórico e artilharia</h3></header><div class='panel-body'>
 <div class='table-overflow'><table><thead><tr><th>Colocação</th><th>Pontuação no ranking</th></tr></thead><tbody>
 <tr><td>🥇 Campeão</td><td><strong>5 pontos</strong></td></tr>
 <tr><td>🥈 Vice-campeão</td><td><strong>3 pontos</strong></td></tr>
 <tr><td>🥉 3º colocado</td><td><strong>2 pontos</strong></td></tr>
 </tbody></table></div>
 <p>O ranking soma os pontos dos <strong>campeonatos oficiais concluídos</strong>. Competições de teste não contam. A Copa-Louça não atribui pontos ao ranking, mas registra as lavagens.</p>
 <p>A artilharia do campeonato contabiliza os gols registrados nas partidas; a Copa-Louça fica separada da artilharia principal.</p>
 </div></section>
 <section class='panel'><header class='panel-head'><h3>6. Mercado de transferências</h3></header><div class='panel-body'>
 <p>Os técnicos podem enviar propostas a outros clubes usando jogadores do próprio elenco. A negociação pode ser uma <strong>transferência direta</strong> ou uma <strong>troca de jogadores</strong>.</p>
 <p>O clube destinatário pode <strong>aceitar ou recusar</strong> a proposta. Uma proposta aceita ainda precisa da <strong>homologação da administração</strong>. Os elencos só são modificados após essa homologação.</p>
 <p>O administrador também pode intermediar as negociações. As propostas ficam disponíveis no mercado com seus respectivos status.</p>
 </div></section>
 <section class='panel'><header class='panel-head'><h3>7. Administração e integridade dos resultados</h3></header><div class='panel-body'>
 <p>Apenas a administração pode <strong>lançar ou corrigir placares</strong>, <strong>avançar as fases</strong>, <strong>homologar transferências</strong> e <strong>vincular técnicos aos clubes</strong>.</p>
 <p>Depois que o campeonato avança, os resultados de fases anteriores ficam bloqueados para preservar o chaveamento. Técnicos só podem gerenciar clubes que lhes foram atribuídos.</p>
 <div class='button-row'><button type='button' class='button gold' data-action='nav' data-page='tournaments'>Ver campeonatos</button><button type='button' class='button' data-action='nav' data-page='offers'>Mercado de transferências</button><button type='button' class='button' data-action='nav' data-page='ranking'>Ver ranking</button></div>
 </div></section>`;}
/* Leitor PES 2011: parâmetros de Option File derivados de https://github.com/moth1995/PES_WE_11_14_OF_Editor (MIT).
MIT License

Copyright (c) 2022 moth1995

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

*/
const PES2011_KEY=[2058578050,2058578078,2058578109,2058578079,2058578084,2058578115,2058578073,2058578105,2058578068,2058578101,2058578095,2058578045,2058578100,2058578111,2058578096,2058578068,2058578101,2058578117,2058578115,2058578071,2058578064,2058578045,2058578078,2058578085,2058578062,2058578116,2058578109,2058578045,2058578115,2058578076,2058578049,2058578093,2058578066,2058578051,2058578082,2058578114,2058578045,2058578093,2058578052,2058578112,2058578073,2058578063,2058578100,2058578102,2058578103,2058578053,2058578085,2058578078,2058578077,2058578115,2058578076,2058578086,2058578116,2058578111,2058578083,2058578109,2058578072,2058578047,2058578081,2058578049,2058578074,2058578048,2058578086,2058578110,2058578098,2058578102,2058578105,2058578050,2058578046,2058578086,2058578095,2058578083,2058578065,2058578062,2058578047,2058578116,2058578109,2058578100,2058578068,2058578100,2058578109,2058578104,2058578079,2058578084,2058578084,2058578083,2058578084,2058578098,2058578096,2058578070,2058578068,2058578110,2058578094,2058578045,2058578114,2058578082,2058578116,2058578068,2058578114,2058578097,2058578085,2058578115,2058578072,2058578068,2058578047,2058578099,2058578076,2058578101,2058578086,2058578117,2058578052,2058578109,2058578070,2058578050,2058578118,2058578046,2058578109,2058578098,2058578099,2058578064,2058578048,2058578103,2058578069,2058578075,2058578068,2058578085,2058578110,2058578111,2058578114,2058578110,2058578081,2058578084,2058578077,2058578073,2058578084,2058578100,2058578104,2058578063,2058578083,2058578049,2058578065,2058578109,2058578105,2058578099,2058578105,2058578062,2058578069,2058578070,2058578065,2058578066,2058578047,2058578100,2058578107,2058578077,2058578062,2058578050,2058578113,2058578080,2058578065,2058578083,2058578095,2058578111,2058578096,2058578044,2058578116,2058578053,2058578084,2058578077,2058578118,2058578100,2058578072,2058578044,2058578073,2058578104,2058578117,2058578074,2058578069,2058578110,2058578050,2058578045,2058578045,2058578047,2058578047,2058578106,2058578064,2058578099,2058578095,2058578063,2058578067,2058578068,2058578049,2058578108,2058578098,2058578115,2058578099,2058578097,2058578106,2058578097,2058578116,2058578116,2058578110,2058578118,2058578099,2058578111,2058578106,2058578109,2058578101,2058578093,2058578077,2058578053,2058578061,2058578098,2058578050,2058578086,2058578104,2058578098,2058578113,2058578102,2058578065,2058578077,2058578082,2058578044,2058578050,2058578085,2058578117,2058578045,2058578117,2058578113,2058578082,2058578051,2058578110,2058578103,2058578096,2058578069,2058578052,2058578114,2058578046,2058578044,2058578047,2058578108,2058578083,2058578075,2058578077,2058578069,2058578050,2058578101,2058578063,2058578082,2058578052,2058578108,2058578106,2058578109,2058578112,2058578062,2058578071,2058578051,2058578047,2058578097,2058578062,2058578100,2058578048,2058578080,2058578080,2058578077,2058578047,2058578048,2058578096,2058578100,2058578118,2058578105,2058578096,2058578072,2058578085,2058578084,2058578061,2058578114,2058578044,2058578049,2058578053,2058578093,2058578064,2058578049,2058578083,2058578069,2058578073,2058578104,2058578080,2058578098,2058578103,2058578093,2058578049,2058578044,2058578099,2058578094,2058578070,2058578103,2058578070,2058578062,2058578078,2058578102,2058578104,2058578109,2058578068,2058578067,2058578108,2058578108,2058578076,2058578086,2058578053,2058578104,2058578093,2058578070,2058578105,2058578110,2058578094,2058578112,2058578086,2058578049,2058578101,2058578086,2058578108,2058578071,2058578095,2058578079,2058578097,2058578116,2058578111,2058578046,2058578103,2058578071,2058578067,2058578063,2058578096,2058578048,2058578079,2058578103,2058578068,2058578114,2058578079,2058578072,2058578102,2058578115,2058578053,2058578047,2058578084,2058578046,2058578110,2058578044,2058578108,2058578101,2058578078,2058578073,2058578086,2058578049,2058578107,2058578069,2058578077,2058578086,2058578079,2058578110,2058578048,2058578116,2058578101,2058578108,2058578081,2058578093,2058578113,2058578065,2058578045,2058578080,2058578109,2058578075,2058578097,2058578071,2058578049,2058578053,2058578078,2058578050,2058578075,2058578067,2058578083,2058578061,2058578116,2058578116,2058578075,2058578093,2058578116,2058578100,2058578093,2058578052,2058578085,2058578047,2058578095,2058578081,2058578045,2058578044,2058578101,2058578097,2058578110,2058578115,2058578096,2058578069,2058578053,2058578050,2058578112,2058578085,2058578104,2058578082,2058578073,2058578099,2058578081,2058578045,2058578079,2058578071,2058578080,2058578047,2058578113,2058578076,2058578082,2058578117,2058578086,2058578046,2058578099,2058578068,2058578074,2058578108,2058578064,2058578077,2058578115,2058578066,2058578074,2058578104,2058578082,2058578115,2058578117,2058578082,2058578117,2058578048,2058578053,2058578107,2058578079,2058578116,2058578081,2058578086,2058578064,2058577996];
function decodePS2(raw){
 const check=(v,m)=>{if(!v)throw Error(m);};
 check(raw.length===8650752||raw.length===8388608,'Tamanho de Memory Card incompatível (8 MB).');
 let a=raw;if(raw.length===8650752){a=new Uint8Array(8388608);for(let i=0,j=0;i<raw.length;i+=528,j+=512)a.set(raw.subarray(i,i+512),j);}
 const v=new DataView(a.buffer,a.byteOffset,a.byteLength),u=o=>v.getUint32(o,true),h=o=>v.getUint16(o,true),str=b=>new TextDecoder('utf-8',{fatal:true}).decode(b).split('\0')[0];
 check(str(a.subarray(0,28))==='Sony PS2 Memory Card Format ','Cabeçalho inválido.');
 check(h(40)===512&&h(42)===2&&u(48)===8192,'Geometria incompatível.');
 const base=u(52),max=u(56),root=u(60);check(base>0&&base+max<=8192&&root<max,'Superbloco inválido.');
 function next(c){const fatIndex=Math.floor(c/256),indirect=u(80+4*Math.floor(fatIndex/256));check(indirect>0&&indirect<base,'IFC inválido.');const fat=u(indirect*1024+4*(fatIndex%256));check(fat>0&&fat<base,'FAT inválida.');const val=u(fat*1024+4*(c%256));check((val>>>31)===1,'Cluster não alocado.');return val&0x7fffffff;}
 function chain(c,length){check(Number.isInteger(length)&&length>0&&length<=8388608,'Comprimento inválido.');const out=new Uint8Array(length),seen=new Set();let pos=0;while(pos<length){check(c<max&&!seen.has(c),'Cadeia de clusters inválida.');seen.add(c);const block=a.subarray((base+c)*1024,(base+c+1)*1024);out.set(block.subarray(0,Math.min(1024,length-pos)),pos);pos+=Math.min(1024,length-pos);c=next(c);}check(c===0x7fffffff,'Comprimento da cadeia divergente.');return out;}
 function dir(c,n){check(n>0&&n<=8192,'Diretório inválido.');const b=chain(c,n*512),d=new DataView(b.buffer),entries=[];for(let i=0;i<n;i++){const o=i*512,mode=d.getUint16(o,true);if(!(mode&0x8000))continue;entries.push({mode,name:str(b.subarray(o+64,o+96)),size:d.getUint32(o+4,true),cluster:d.getUint32(o+16,true),day:b[o+28],month:b[o+29],year:d.getUint16(o+30,true)});}return entries;}
 const opt='BASLUS-219422011OPT',entries=dir(root,u((base+root)*1024+4)),folders=entries.filter(x=>x.name===opt&&(x.mode&32));check(folders.length===1,'Option File BASLUS-219422011OPT não encontrado. Use o cartão com os elencos.');
 const files=dir(folders[0].cluster,folders[0].size).filter(x=>x.name===opt&&(x.mode&16));check(files.length===1&&files[0].size===1120256,'Option File incompatível.');
 const f=files[0],b=chain(f.cluster,f.size),d=new DataView(b.buffer),blocks=[12,5144,7608,12404,35232,664752,758672,770828,939456,1095092,1098748],sizes=[4852,2296,4782,22816,628680,93904,12144,168616,155624,2604,21284];
 for(let i=1;i<blocks.length;i++){let k=0;for(let o=blocks[i];o+4<=blocks[i]+sizes[i];o+=4){d.setUint32(o,((d.getUint32(o,true)-PES2011_KEY[k]+PES2011_KEY.at(-1))^PES2011_KEY.at(-1))>>>0,true);k=(k+1)%PES2011_KEY.length;}}
 const clubs={'Milan':[53,'A.C. MILAN'],'Real Madrid':[88,'REAL MADRID C.F.'],'Manchester United':[11,'MANCHESTER UNITED'],'Bayern de Munique':[105,'BAYERN MÜNCHEN'],'Benfica':[118,'SPARTAK MOSCOW'],'PSG':[34,'PARIS SAINT-GERMAIN'],'Barcelona':[80,'FC BARCELONA'],'Inter de Milão':[49,'INTER'],'Juventus':[50,'JUVENTUS F.C.'],'Fiorentina':[47,'ACF FIORENTINA']}; // Identidades 2027 confirmadas: Benfica ainda usa o slot Spartak no save de referência.
 const attributes=['Ataque','Defesa','Equilíbrio corporal','Resistência','Velocidade máxima','Aceleração','Resposta','Agilidade','Precisão do drible','Velocidade do drible','Precisão passe curto','Velocidade passe curto','Precisão passe longo','Velocidade passe longo','Precisão do chute','Força do chute','Técnica de chute','Precisão falta','Efeito','Cabeceio','Salto','Trabalho em equipe','Técnica','Agressividade','Mentalidade','Habilidade de goleiro'],positions=['GK','CWP','CB','SB','DMF','WB','CMF','SMF','AMF','WF','SS','CF'],rows=[],ids=new Set();
 for(const [club,[i,expected]] of Object.entries(clubs)){
  check(str(b.subarray(758672+88*i,758672+88*i+49))===expected,'Identidade do clube divergente no Option File: '+club+'. Use o CSV após conciliação.');
  const shirts=new Set();for(let j=0;j<32;j++){const id=d.getUint16(671182+2*1725+64*i+2*j,true);if(!id)continue;check(!ids.has(id),'ID duplicado no elenco: '+id);ids.add(id);check(id<5070||(id>=32768&&id<32952),'ID fora do formato PES 2011.');const o=id>=32768?12404+124*(id-32768):35232+124*id;const name=new TextDecoder('utf-16le',{fatal:true}).decode(b.subarray(o,o+32)).split('\0')[0].trim(),shirt=b[664752+1725+32*i+j]+1,pos=(d.getUint16(o+53,true)>>4)&15;check(name&&pos<=12&&shirt<=99&&!shirts.has(shirt),'Jogador ou camisa inválida: '+club+' / '+id);shirts.add(shirt);const attrs=Object.fromEntries(attributes.map((k,i)=>[k,b[o+54+i]&127]));check(Object.values(attrs).every(x=>x>=1&&x<=99),'Atributo inválido: '+name);rows.push({club,name,position:positions[Math.max(0,pos-1)],pes_player_id:id,shirt_no:shirt,attrs});}
  check(shirts.size>=16,'Elenco incompleto: '+club);
 }
 const date=String(f.year).padStart(4,'0')+'-'+String(f.month).padStart(2,'0')+'-'+String(f.day).padStart(2,'0');
 check(f.year>=2000&&f.year<=2100&&Number.isFinite(Date.parse(date+'T00:00:00Z'))&&new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date,'Data do Option File inválida.');
 return {rows,hasAttributes:true,date};
}

let importDraft=null;
function parseRosterCSV(raw){
 const text=String(raw).replace(/^\uFEFF/,'');
 const headerLine=text.split(/\r?\n/,1)[0],sep=headerLine.includes(';')?';':',';
 const records=[];let row=[],field='',quoted=false,closed=false;
 for(let i=0;i<text.length;i++){
  const ch=text[i];
  if(quoted){if(ch==='"'){if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=ch;continue;}
  if(ch===sep){row.push(field.trim());field='';closed=false;continue;}
  if(ch==='\r'||ch==='\n'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(field.trim());if(row.some(Boolean))records.push(row);row=[];field='';closed=false;continue;}
  if(closed){if(ch===' '||ch==='\t')continue;throw Error('CSV inválido após aspas.');}
  if(ch==='"'){if(field.length)throw Error('Aspas inválidas no CSV.');quoted=true;}else field+=ch;
 }
 if(quoted)throw Error('CSV contém aspas não fechadas.');
 row.push(field.trim());if(row.some(Boolean))records.push(row);
 if(records.length<2)throw Error('Arquivo sem jogadores.');
 const head=records.shift(),required=['Clube','Jogador','Camisa','Posição PES','ID no PES'],attributes=pesAttributeGroups.flatMap(([,keys])=>keys);
 const allowed=new Set([...required,...attributes,'index']);
 if(new Set(head).size!==head.length||required.some(k=>!head.includes(k))||head.some(k=>!allowed.has(k)))throw Error('Cabeçalho inválido. Use o CSV de elencos ou de atributos extraído do PES.');
 const attrCount=attributes.filter(k=>head.includes(k)).length;
 if(attrCount!==0&&attrCount!==26)throw Error('Os atributos devem estar ausentes ou conter as 26 colunas completas.');
 if(records.length>1024)throw Error('Arquivo excede o limite de 1024 jogadores.');
 const ids=new Set(),shirts=new Set(),counts=new Map();
 const result=records.map((r,i)=>{
  const error=msg=>{throw Error('Linha '+(i+2)+': '+msg);};
  if(r.length!==head.length)error('Quantidade de colunas incorreta.');
  const get=k=>r[head.indexOf(k)],rawClub=get('Clube'),club=({'A.C. MILAN':'Milan','REAL MADRID C.F.':'Real Madrid','MANCHESTER UNITED':'Manchester United','BAYERN MÜNCHEN':'Bayern de Munique','SPARTAK MOSCOW':'Benfica','PARIS SAINT-GERMAIN':'PSG','FC BARCELONA':'Barcelona','INTER':'Inter de Milão','JUVENTUS F.C.':'Juventus','ACF FIORENTINA':'Fiorentina'})[rawClub]||rawClub,name=get('Jogador'),position=get('Posição PES'),id=get('ID no PES'),shirt=get('Camisa');
  if(!club||club.length>100||!name||name.length>100)error('Clube ou jogador inválido.');
  if(!Object.prototype.hasOwnProperty.call(scoutingPositions,position))error('Posição PES inválida.');
  if(!/^\d+$/.test(id)||Number(id)<1||Number(id)>65535)error('ID PES inválido.');
  if(!/^\d+$/.test(shirt)||Number(shirt)<1||Number(shirt)>99)error('Camisa inválida.');
  const pid=Number(id),number=Number(shirt),slot=club+'\u0000'+number;
  if(ids.has(pid))error('ID PES duplicado: '+pid);ids.add(pid);
  if(shirts.has(slot))error('Camisa duplicada no clube: '+number);shirts.add(slot);
  counts.set(club,(counts.get(club)||0)+1);if(counts.get(club)>32)error('Clube com mais de 32 jogadores.');
  const attrs=attrCount?Object.fromEntries(attributes.map(k=>{const v=get(k);if(!/^\d+$/.test(v)||Number(v)<1||Number(v)>99)error('Atributo inválido: '+k);return [k,Number(v)];})):null;
  return {club,name,position,pes_player_id:pid,shirt_no:number,attrs};
 });
 return {rows:result,hasAttributes:attrCount===26};
}
function rosterImportPreview(parsed,players,clubs){
 const active=clubs.filter(c=>c.is_active!==false),byClub=new Map(active.map(c=>[c.name,c])),byId=new Map(players.filter(p=>p.pes_player_id!=null).map(p=>[Number(p.pes_player_id),p]));
 const errors=[],items=[],seen=new Set(),clubNames=new Set(parsed.rows.map(r=>r.club));
 for(const name of clubNames)if(!byClub.has(name))errors.push('Clube desconhecido ou inativo: '+name);
 for(const club of active)if(!clubNames.has(club.name))errors.push('Clube ativo ausente do arquivo: '+club.name);
 for(const row of parsed.rows){
  const current=byId.get(row.pes_player_id),target=byClub.get(row.club);seen.add(row.pes_player_id);
  const changes=[];
  if(!current){changes.push('Novo ID PES');const candidates=players.filter(p=>scoutingNormalize(p.name)===scoutingNormalize(row.name));if(candidates.length)changes.push('Nome já cadastrado — revisar identidade');}
  else{
   if(scoutingNormalize(current.name)!==scoutingNormalize(row.name))changes.push('Nome diferente — revisar identidade');
   else if(current.name!==row.name)changes.push('Grafia alterada');
   if(current.is_active===false)changes.push('Reativação');
   if(target&&current.club_id!==target.id)changes.push('Mudança de clube');
   if(current.position!==row.position)changes.push('Posição alterada');
   if(Number(current.shirt_no)!==row.shirt_no)changes.push('Camisa alterada');
   if(row.attrs){const changed=Object.keys(row.attrs).filter(k=>current.pes_attributes?.[k]!==row.attrs[k]);if(changed.length)changes.push(changed.length+' atributo(s) alterado(s)');}
  }
  if(changes.length)items.push({row,current,changes});
 }
 const missing=players.filter(p=>p.is_active!==false&&(p.pes_player_id==null||!seen.has(Number(p.pes_player_id))));
 return {errors,items,missing,newCount:items.filter(x=>!x.current).length,moves:items.filter(x=>x.current&&x.changes.includes('Mudança de clube')).length,identity:items.filter(x=>x.changes.some(s=>s.includes('revisar identidade'))).length,unchanged:parsed.rows.length-items.length};
}
function rosterExpectedSnapshot(players,clubs){return {players:Object.fromEntries(players.map(p=>[p.id,[p.name,p.club_id,p.position??null,p.shirt_no??null,p.pes_player_id??null,p.is_active,p.pes_attributes??null,p.pes_attributes_date??null]])),clubs:Object.fromEntries(clubs.map(c=>[c.id,[c.name,c.is_active]]))};}
function rosterConfirmationBlock(draft,p){
 const issues=[...p.errors];
 if(p.identity||p.items.some(x=>x.changes.includes('Grafia alterada')))issues.push('Concilie manualmente os nomes e IDs divergentes.');
 if(data.players.some(x=>x.is_active!==false&&x.pes_player_id==null))issues.push('Existem jogadores ativos sem ID PES.');
 if(data.transfer_offers.some(x=>['pendente','aceita'].includes(x.status)))issues.push('Resolva as propostas pendentes ou aceitas.');
 for(const club of activeClubs()){const n=draft.parsed.rows.filter(x=>x.club===club.name).length;if(n<16||n>32)issues.push(club.name+': o arquivo completo deve ter de 16 a 32 jogadores.');}
 if(issues.length)return '<div class="panel-body">'+issues.map(x=>notice(x)).join('')+'</div>';
 return '<div class="panel-body"><form id="applyRosterImportForm"><p><strong>Confirmação definitiva</strong></p><p>Use apenas o save atualizado, da mesma origem e com o mesmo cadastro de IDs. A data do Memory Card depende do relógio do console/emulador. Cadastros ausentes serão inativados; os gols e resultados históricos permanecerão. Alterações exigem data posterior à última referência registrada.</p><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="reviewed" required style="width:auto"> Conferi a prévia, os IDs PES e os jogadores ausentes.</label><div class="button-row"><button class="button gold" type="submit">Confirmar importação</button></div></form></div>';
}
async function applyRosterDraft(form){
 const draft=importDraft;
 if(!isAdmin()||!draft||draft.owner!==currentUser?.id||!form.elements.reviewed.checked)return inform('Revise a prévia antes de confirmar.','error');
 if(!confirm('Confirmar atualização definitiva dos elencos conforme o CSV analisado?'))return;
 const btn=form.querySelector('button[type=submit]');if(btn)btn.disabled=true;
 try{
 const result=await sb.rpc('apply_roster_import',{p_rows:draft.parsed.rows,p_date:draft.date,p_filename:draft.filename,p_expected:draft.expected});
 if(result.error)throw result.error;
 importDraft=null;
 await loadData();
 inform(result.data?.no_change?'Arquivo idêntico à base. Nenhuma alteração necessária.':'Importação concluída: '+result.data.total+' jogadores ativos, '+result.data.added+' novos, '+result.data.changed+' atualizados, '+result.data.removed+' inativados e '+result.data.movements+' movimentações.');
 }catch(e){inform(e.message,'error');if(btn)btn.disabled=false;}
}
function importPreviewPanel(){
 if(!isAdmin())return '';
 const draft=importDraft&&importDraft.owner===currentUser?.id?importDraft:null;
 const form='<section class="panel"><header class="panel-head"><h3>Central de importação de saves</h3></header><div class="panel-body"><p>Selecione o Memory Card do PES 2011 ou um CSV extraído. Confirme somente após revisar todas as diferenças.</p><form id="rosterPreviewForm"><label>Memory Card (.ps2) ou CSV<input type="file" name="roster" accept=".ps2,.csv,text/csv" required></label><label>Data do save (obrigatória para CSV)<input type="date" name="saveDate"></label><div class="button-row"><button type="submit" class="button gold">Analisar arquivo</button>'+(draft?'<button type="button" class="button xsmall" data-action="clearRosterPreview">Limpar análise</button>':'')+'</div></form><p class="muted small">Aceita o Memory Card de 8 MB com Option File BASLUS-219422011OPT e os dez slots confirmados da temporada 2027, ou CSV de elencos/atributos. O Benfica ainda é lido do slot Spartak Moscou do save de referência; alterações de slot exigem nova conferência. A data do .ps2 é lida do próprio Option File. O cartão é lido localmente, sem envio do binário ao servidor. A atualização exige confirmação explícita e validação no servidor.</p></div></section>';
 if(!draft)return form;
 const p=rosterImportPreview(draft.parsed,data.players,data.clubs);
 const oldClub=x=>x?data.clubs.find(c=>c.id===x.club_id)?.name||'—':'—';
 const rows=p.items.map(x=>'<tr><td>'+htmlEscape(x.row.name)+'<small> • ID '+x.row.pes_player_id+'</small></td><td>'+htmlEscape(oldClub(x.current))+'</td><td>'+htmlEscape(x.row.club)+'</td><td>'+htmlEscape(x.changes.join(' • '))+'</td></tr>').join('');
 const missing=p.missing.map(x=>'<tr><td>'+htmlEscape(x.name)+'</td><td>'+htmlEscape(oldClub(x))+'</td><td>'+htmlEscape(x.pes_player_id??'Sem ID')+'</td><td>Ausente no CSV — revisar antes de inativar</td></tr>').join('');
 return form+'<section class="panel"><header class="panel-head"><h3>Prévia • '+htmlEscape(draft.filename)+'</h3></header><div class="panel-body"><p>'+htmlEscape(fmt(draft.date))+' • '+draft.parsed.rows.length+' jogadores • '+(draft.parsed.hasAttributes?'26 atributos por atleta':'Somente elenco')+'</p>'+statsTiles([[p.unchanged,'Sem alteração'],[p.newCount,'Novos IDs'],[p.moves,'Mudanças de clube'],[p.missing.length,'Ausentes'],[p.identity,'Identidades a revisar'],[p.items.length,'Cadastros com diferenças']])+p.errors.map(e=>notice(e)).join('')+'<p class="muted small">Um ID igual não garante a identidade em saves de origem diferente. Confira alterações de nomes e ausências. O mesmo arquivo pode ser analisado repetidamente sem gravar dados.</p></div><div class="table-overflow"><table><thead><tr><th>Jogador</th><th>Clube atual</th><th>Clube no CSV</th><th>Diferenças</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+(!rows?notice('Nenhuma diferença detectada nos jogadores presentes.'): '')+(missing?'<div class="table-overflow"><table><thead><tr><th>Jogador ausente</th><th>Clube atual</th><th>ID PES</th><th>Situação</th></tr></thead><tbody>'+missing+'</tbody></table></div>':'')+rosterConfirmationBlock(draft,p)+'</section>';
}
async function readRosterPreview(form){
 if(!isAdmin())return inform('Somente administração.','error');
 const file=form.elements.roster.files?.[0],date=form.elements.saveDate.value,owner=currentUser.id;
 if(!file)return inform('Selecione o Memory Card ou CSV.','error');
 const binary=/\.ps2$/i.test(file.name);
 if(binary?![8650752,8388608].includes(file.size):(!/\.csv$/i.test(file.name)||file.size>2*1024*1024||!date))return inform('Envie um Memory Card PS2 de 8 MB ou um CSV de até 2 MB com a data do save.','error');
 importDraft=null;
 try{const parsed=binary?decodePS2(new Uint8Array(await file.arrayBuffer())):parseRosterCSV(await file.text());if(!isAdmin()||currentUser?.id!==owner)return;if(binary&&date&&date!==parsed.date)throw Error('Data informada diverge da data do Option File: '+parsed.date);importDraft={parsed,filename:file.name,date:binary?parsed.date:date,owner,expected:rosterExpectedSnapshot(data.players,data.clubs)};render();}catch(e){render();inform(e.message,'error');}
}
function adminView(){if(!isAdmin())return notice('Apenas administradores.');
 const coaches=data.profiles.filter(p=>!p.is_admin&&p.access_status==='approved');
 const pending=accessRequests.filter(p=>p.access_status==='pending');
 const denied=accessRequests.filter(p=>p.access_status==='denied');
 const accessPanel=`<section class="panel"><header class="panel-head"><h3>🔐 Solicitações de acesso</h3><span class="muted small">${pending.length} aguardando</span></header><div class="panel-body"><p>Aprove ou recuse os novos cadastros. Só é possível aprovar e-mails confirmados.</p></div><div class="stack-list">${[...pending,...denied].map(p=>`<div class="offer-row"><div><strong>${htmlEscape(p.display_name)}</strong><small>${htmlEscape(p.email||'')} • ${p.confirmed?'E-mail confirmado':'E-mail pendente'} • ${p.access_status==='denied'?'Recusado':'Pendente'}</small></div><div class="button-row">${p.confirmed?`<button class="button xsmall gold" data-action="reviewAccess" data-id="${p.user_id}" data-decision="approved">Aprovar</button>`:''}${p.access_status==='pending'?`<button class="button xsmall" data-action="reviewAccess" data-id="${p.user_id}" data-decision="denied">Recusar</button>`:''}</div></div>`).join('')||'<div class="panel-body">Nenhuma solicitação pendente.</div>'}</div></section>`;
 const assigned=activeClubs().filter(c=>Boolean(c.coach_id));
 const unassignedCoaches=coaches.filter(p=>!assigned.some(c=>c.coach_id===p.id));
 const awaitingApproval=data.transfer_offers.filter(o=>o.status==='aceita'&&!o.is_test).length;
 const statusLabel=p=>coachEmailStatus[p.id]===true?'✓ E-mail confirmado':coachEmailStatus[p.id]===false?'⏳ E-mail pendente':'Status indisponível';
 const confirmedCoaches=coaches.filter(p=>coachEmailStatus[p.id]===true).length;
 const pendingCoaches=coaches.filter(p=>coachEmailStatus[p.id]===false).length;
 return `${sectionTitle('Administração da liga','Vincule os técnicos cadastrados aos clubes e consulte as contas autorizadas.')}
 ${importPreviewPanel()}
 ${transferWindowPanel()}
 ${accessPanel}
 ${statsTiles([[coaches.length,'Técnicos cadastrados'],[assigned.length,'Clubes com técnico'],[activeClubs().length-assigned.length,'Clubes sem técnico'],[awaitingApproval,'Transferências para homologar']])}
 <section class="panel"><header class="panel-head"><h3>🚀 Compartilhar acesso à COPOLLGA</h3></header><div class="panel-body"><p>Envie o convite para que os participantes solicitem acesso. Eles devem confirmar o e-mail e aguardar sua aprovação. Depois, vincule os clubes abaixo.</p><div class="button-row"><button type="button" class="button gold" data-action="copyInvite">Copiar convite para os técnicos</button></div><p class="muted small">Liberação inicial para testes com participantes. Notificações automáticas por e-mail ainda não estão ativadas.</p></div></section>
  <section class="panel"><header class="panel-head"><h3>Confirmação de e-mail dos técnicos</h3><span class="muted small">${confirmedCoaches} confirmado(s) • ${pendingCoaches} pendente(s)</span></header><div class="panel-body">${coaches.map(p=>`<div class="offer-row"><strong>${htmlEscape(p.display_name)}</strong><span class="muted small">${statusLabel(p)}</span></div>`).join('')||notice('Nenhum técnico cadastrado.')}</div></section>
 <section class="panel"><header class="panel-head"><h3>Técnicos sem clube atribuído</h3><span class="muted small">${unassignedCoaches.length} pendente(s) de vínculo</span></header><div class="panel-body">${unassignedCoaches.length?'<p>'+unassignedCoaches.map(p=>htmlEscape(p.display_name)).join(' • ')+'</p>':notice('Todos os técnicos cadastrados possuem clube atribuído.')}<p class="muted small" style="margin-top:10px">Para vincular um novo técnico, verifique se o status está confirmado no quadro acima. Participantes com confirmação pendente não aparecem como novas opções no seletor.</p></div></section>
 <section class="panel"><header class="panel-head"><h3>✉️ Notificações por e-mail — Mailjet</h3></header><div class="panel-body"><p>Envie um único e-mail de teste para a conta do administrador. O envio usa o Supabase e não expõe as chaves da Mailjet.</p><div class="button-row"><button type="button" class="button gold" data-action="testMailjet">Enviar e-mail de teste</button></div><p class="muted small">Nenhum comunicado será enviado automaticamente aos técnicos nesta etapa.</p></div></section>
 ${notice('Os usuários criam a própria conta por e-mail. Para manter o sistema seguro, a primeira permissão de administrador deve ser concedida pelo SQL Editor do Supabase. Técnicos NÃO podem se promover a administradores.')}
 <section class="panel"><header class="panel-head"><h3>Responsáveis pelos clubes</h3></header><div class="panel-body"><div class="assign-grid">${activeClubs().map(c=>`<form class="assign-row" data-form="assignCoach"><span>${team(c.id,true)}</span><input type="hidden" name="club" value="${c.id}"/><select name="coach"><option value="">Sem técnico</option>${data.profiles.filter(p=>!p.is_admin&&(coachEmailStatus[p.id]===true||c.coach_id===p.id)).map(p=>`<option value="${p.id}" ${c.coach_id===p.id?'selected':''}>${htmlEscape(p.display_name)} (${p.id.slice(0,6)})</option>`).join('')}</select><button class="button xsmall" type="submit">Salvar</button></form>`).join('')}</div></div></section>`;}
function render(){if(!currentUser)return renderAuth();if(accessState!=='approved')return renderAccessGate();const view=({home:homeView,coachPanel:coachPanelView,notices:noticesView,tournaments:tournamentsView,specialCup:specialCupView,agenda:agendaView,matches:matchesView,standings:standingsView,scorers:scorersView,clubs:clubsView,playerCompare:playerCompareView,playerScouting:playerScoutingView,offers:offersView,transferHistory:transferHistoryView,rules:rulesView,stats:statsView,archive2026:()=>historico2026View(archive2026Tab),compare:compareView,rivalries:rivalriesView,history:historyView,records:recordsView,champions:championsView,hallOfFame:hallOfFameView,trophyGallery:trophyGalleryView,awards:awardsView,ranking:rankingView,admin:adminView})[page]||homeView;appRoot().innerHTML=appShell(view());}
function renderAccessGate(){appRoot().innerHTML=`<div class="auth-page"><div class="auth-left"><img src="${logo}" alt="COPOLLGA"/><h1>A LIGA É NOSSA.</h1><p>Acesso restrito aos participantes autorizados.</p></div><main class="auth-card"><span class="eyebrow">CONTROLE DE ACESSO</span><h2>${accessState==='denied'?'Solicitação não aprovada':'Aguardando aprovação'}</h2><p>${accessState==='denied'?'Sua solicitação foi recusada. Fale com a administração.':'Seu cadastro foi recebido. Confirme seu e-mail e aguarde a aprovação do administrador.'}</p><div class="note">Confirmar o e-mail não libera acesso automaticamente.</div><div class="button-row"><button class="button gold" data-action="refreshAccess">Verificar aprovação</button><button class="button" data-action="logout">Sair</button></div></main></div>${alertHtml()}`;}
const eyeOpenIcon='<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const eyeClosedIcon='<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18M9.9 5.2A11.7 11.7 0 0 1 12 5c6.4 0 10 7 10 7a18 18 0 0 1-3.1 3.9M6.2 6.2C3.6 8.1 2 12 2 12s3.6 7 10 7a10.3 10.3 0 0 0 4.2-.9"/><path d="M10 10a3 3 0 0 0 4 4"/></svg>';
function passwordFieldMarkup(id,name,length,autocomplete,placeholder=''){
 return '<div class="password-field"><input id="'+id+'" name="'+name+'" type="password" required minlength="'+length+'" autocomplete="'+autocomplete+'"'+(placeholder?' placeholder="'+htmlEscape(placeholder)+'"':'')+' /><button type="button" class="password-toggle" data-action="togglePassword" data-target="'+id+'" aria-controls="'+id+'" aria-label="Mostrar senha" aria-pressed="false" title="Mostrar senha">'+eyeOpenIcon+'</button></div>';
}

function renderAuth(){appRoot().innerHTML=`<div class="auth-page"><div class="auth-left"><img src="${logo}" alt="Emblema oficial original COPOLLGA"/><h1>A LIGA É NOSSA.</h1><p>Campeonatos. Clubes. Transferências. Um só lugar, em todos os celulares.</p></div><main class="auth-card"><span class="eyebrow">COPOLLGA 6.0 — ONLINE</span><h2>Entre para a liga</h2><p>Utilize sua conta. O administrador definirá qual clube você poderá gerenciar.</p><div class="auth-tabs"><button class="active" data-action="authTab" data-tab="login">Entrar</button><button data-action="authTab" data-tab="signup">Criar conta</button></div><form id="authForm"><div id="nameField" style="display:none"><label>Nome exibido<input name="displayName" placeholder="Seu nome" autocomplete="nickname"/></label></div><label>E-mail<input name="email" type="email" required autocomplete="email" placeholder="voce@exemplo.com" /></label><label>Senha${passwordFieldMarkup("loginPassword","password",6,"current-password","Mínimo de 6 caracteres")}</label><input name="authMode" type="hidden" value="login"/><button type="submit" class="button gold block">Entrar na COPOLLGA</button></form><div class="auth-help" style="margin-top:13px;text-align:center"><button class="link-button" type="button" data-action="resendConfirmation">Não recebeu o e-mail? Reenviar confirmação</button><div style="margin-top:8px"><button class="link-button" type="button" data-action="forgotPassword">Esqueci minha senha</button></div></div><div class="caption">Após confirmar o e-mail, selecione Entrar. Se o link voltar a esta tela, tente entrar com sua senha. Suas credenciais são tratadas pelo Supabase Auth.</div><div class="note" style="margin:13px 0 0"><strong>Primeiro acesso:</strong> clique em Criar conta, use seu próprio e-mail e confirme o cadastro pela mensagem recebida (confira também o spam). Depois, volte e entre com e-mail e senha. Depois de confirmar o e-mail, aguarde a aprovação da administração. Não compartilhe sua senha.</div></main></div>${alertHtml()}`;}
function renderPasswordReset(){
 appRoot().innerHTML=`<div class="auth-page"><div class="auth-left"><img src="${logo}" alt="Emblema oficial original COPOLLGA"/><h1>REDEFINA SUA SENHA.</h1><p>Proteja sua conta e continue acompanhando a COPOLLGA.</p></div><main class="auth-card"><span class="eyebrow">COPOLLGA 6.0 — CONTA SEGURA</span><h2>Criar nova senha</h2><p>Use uma senha exclusiva com pelo menos 8 caracteres.</p><form id="resetPasswordForm" style="margin-top:18px"><label>Nova senha${passwordFieldMarkup("newPassword","newPassword",8,"new-password")}</label><label>Confirme a nova senha${passwordFieldMarkup("confirmPassword","confirmPassword",8,"new-password")}</label><button type="submit" class="button gold block">Salvar nova senha</button></form><div class="caption">Não compartilhe sua senha com ninguém, nem com o administrador da liga.</div></main></div>${alertHtml()}`;
}
function renderNotConfigured(){appRoot().innerHTML=`<main class="setup-page"><img src="${logo}" alt="Emblema oficial COPOLLGA"/><h1>COPOLLGA 6.0 — preparada para a internet</h1><p>O código está pronto para configurar. Ainda faltam as credenciais públicas do banco de dados do organizador.</p><section class="panel"><div class="panel-body"><h3>Para ativar</h3><ol><li>Crie um projeto no Supabase.</li><li>Execute os arquivos SQL da pasta <code>sql</code> na ordem indicada.</li><li>Abra <code>site/config.js</code> e preencha URL e chave pública.</li><li>Publique a pasta <code>site</code> numa hospedagem HTTPS.</li><li>Cadastre a conta administradora e atribua a permissão no SQL Editor.</li></ol><p><b>Não use a chave secreta service_role.</b> Leia <code>GUIA_INSTALACAO.md</code> no ZIP.</p></div></section></main>`;}
function modal(content){const host=$('#modalHost'); if(host)host.innerHTML=`<div class="modal-overlay" data-action="closeModal"><div class="modal-card" role="dialog" aria-modal="true"><button class="modal-close" aria-label="Fechar" data-action="closeModal">✕</button>${content}</div></div>`;}
function closeModal(){const host=$('#modalHost');if(host)host.innerHTML='';}
function editScore(id){const m=data.matches.find(x=>x.id===id);if(!m)return;const t=data.tournaments.find(x=>x.id===m.tournament_id);if(t?.status==='concluido'||(m.stage==='grupos'&&t.status!=='grupos')||(m.stage==='playoff'&&t.status!=='playoffs')||(m.stage==='semi'&&t.status!=='semifinais')){inform('Fase já avançou. O placar está bloqueado para preservar o chaveamento.','error');return;}
modal(`<h2>Resultado da partida</h2><p class="muted">${htmlEscape(club(m.home_club_id).name)} × ${htmlEscape(club(m.away_club_id).name)}</p><form id="scoreForm"><input type="hidden" name="id" value="${id}"/><div class="form-grid"><label>Gols ${htmlEscape(club(m.home_club_id).abbr)}<input type="number" name="home" min="0" max="99" required value="${m.home_goals??0}"/></label><label>Gols ${htmlEscape(club(m.away_club_id).abbr)}<input type="number" name="away" min="0" max="99" required value="${m.away_goals??0}"/></label></div>${m.stage==='grupos'?'':`<p class="muted small">Em caso de empate no mata-mata, informe os pênaltis para definir quem avança.</p><div class="form-grid"><label>Pênaltis mandante<input type="number" name="homepen" min="0" max="99" value="${m.home_pen??''}"/></label><label>Pênaltis visitante<input type="number" name="awaypen" min="0" max="99" value="${m.away_pen??''}"/></label></div>`}<button class="button gold block" type="submit">Salvar resultado</button></form>`);
}
const pesAttributeGroups=[["Ataque e finalização",["Ataque","Precisão do chute","Força do chute","Técnica de chute","Precisão falta","Efeito","Cabeceio"]],["Defesa e goleiro",["Defesa","Resposta","Habilidade de goleiro"]],["Capacidade física",["Equilíbrio corporal","Resistência","Velocidade máxima","Aceleração","Agilidade","Salto"]],["Drible e passes",["Precisão do drible","Velocidade do drible","Precisão passe curto","Velocidade passe curto","Precisão passe longo","Velocidade passe longo","Técnica"]],["Comportamento em campo",["Trabalho em equipe","Agressividade","Mentalidade"]]];
let comparePlayerA='',comparePlayerB='',comparePlayerClubA='all',comparePlayerClubB='all';
function comparablePlayers(){return activePlayers().slice().sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')||club(a.club_id).name.localeCompare(club(b.club_id).name,'pt-BR'));}
function comparisonAttribute(p,key){const value=p?.pes_attributes?.[key];return Number.isInteger(value)&&value>=1&&value<=99?value:null;}
function playerComparisonRows(a,b){return pesAttributeGroups.map(([group,keys])=>[group,keys.map(key=>{const av=comparisonAttribute(a,key),bv=comparisonAttribute(b,key);return {key,av,bv,diff:av===null||bv===null?null:av-bv};})]);}
function playerCompareView(){
 const players=comparablePlayers(),clubs=activeClubs().filter(c=>players.some(p=>p.club_id===c.id)).slice().sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
 const title=sectionTitle('Comparar jogadores','Compare os atributos do PES 2011 lado a lado, sem estimativas de overall.');
 if(players.length<2)return title+notice('São necessários dois jogadores ativos para a comparação.');
 if(comparePlayerClubA!=='all'&&!clubs.some(c=>c.id===comparePlayerClubA))comparePlayerClubA='all';
 if(comparePlayerClubB!=='all'&&!clubs.some(c=>c.id===comparePlayerClubB))comparePlayerClubB='all';
 const listA=players.filter(p=>comparePlayerClubA==='all'||p.club_id===comparePlayerClubA),listB=players.filter(p=>comparePlayerClubB==='all'||p.club_id===comparePlayerClubB);
 if(!listA.some(p=>p.id===comparePlayerA))comparePlayerA=listA.find(p=>p.id!==comparePlayerB)?.id||listA[0].id;
 if(!listB.some(p=>p.id===comparePlayerB)||comparePlayerB===comparePlayerA)comparePlayerB=listB.find(p=>p.id!==comparePlayerA)?.id||'';
 const a=listA.find(p=>p.id===comparePlayerA),b=listB.find(p=>p.id===comparePlayerB);
 const picker=(side,currentClub,currentPlayer,list,other)=>'<div><label>Clube '+side+'<select id="comparePlayerClub'+side+'"><option value="all" '+(currentClub==='all'?'selected':'')+'>Todos os clubes</option>'+clubs.map(c=>'<option value="'+htmlEscape(c.id)+'" '+(currentClub===c.id?'selected':'')+'>'+htmlEscape(c.name)+'</option>').join('')+'</select></label><label>Jogador '+side+'<select id="comparePlayer'+side+'"><option value="" '+(!currentPlayer?'selected':'')+' disabled>Selecione outro jogador</option>'+list.filter(p=>p.id!==other||p.id===currentPlayer).map(p=>'<option value="'+htmlEscape(p.id)+'" '+(p.id===currentPlayer?'selected':'')+'>'+htmlEscape(p.name+' • '+club(p.club_id).name)+'</option>').join('')+'</select></label></div>';
 let out=title+'<section class="panel"><div class="panel-body"><div class="form-grid">'+picker('A',comparePlayerClubA,comparePlayerA,listA,comparePlayerB)+picker('B',comparePlayerClubB,comparePlayerB,listB,comparePlayerA)+'</div><div class="button-row"><button type="button" class="button xsmall" data-action="swapPlayerCompare">⇄ Inverter jogadores</button></div></div></section>';
 if(!a||!b||a.id===b.id)return out+notice('Escolha dois jogadores diferentes para comparar.');
 const playerCard=p=>'<section class="panel"><div class="panel-body" style="text-align:center">'+crest(p.club_id,'large')+'<h3>'+htmlEscape(p.name)+'</h3><p class="muted small">'+htmlEscape(club(p.club_id).name)+' • '+htmlEscape(p.position||'—')+' • Camisa '+htmlEscape(p.shirt_no??'—')+'</p><p class="muted small">Overall: '+htmlEscape(p.overall??'Não validado')+'</p><button type="button" class="button xsmall" data-action="playerProfile" data-id="'+htmlEscape(p.id)+'">Ficha técnica</button></div></section>';
 out+='<div class="two-columns">'+playerCard(a)+playerCard(b)+'</div>';
 if(a.position!==b.position)out+=notice('Os jogadores têm posições diferentes. Uma vantagem numérica em um atributo não determina qual atleta é melhor para uma função.');
 if(a.pes_attributes_date!==b.pes_attributes_date)out+=notice('Os atributos são de datas diferentes ou um jogador não possui dados importados.');
 const cell=(v,highlight)=>v===null?'—':'<strong'+(highlight?' style="color:#4ade80"':'')+'>'+v+'</strong>';
 const groups=playerComparisonRows(a,b);
 out+=groups.map(([group,rows])=>'<section class="panel"><header class="panel-head"><h3>'+htmlEscape(group)+'</h3></header><div class="table-overflow"><table><thead><tr><th>Atributo</th><th>'+htmlEscape(a.name)+'</th><th>'+htmlEscape(b.name)+'</th><th>Dif. A − B</th></tr></thead><tbody>'+rows.map(x=>'<tr><td>'+htmlEscape(x.key)+'</td><td>'+cell(x.av,x.diff!==null&&x.diff>0)+'</td><td>'+cell(x.bv,x.diff!==null&&x.diff<0)+'</td><td>'+ (x.diff===null?'—':x.diff>0?'+'+x.diff:String(x.diff))+'</td></tr>').join('')+'</tbody></table></div></section>').join('');
 return out+'<p class="muted small">O maior valor em cada atributo é destacado. Empates não têm destaque. Diferenças são calculadas como jogador A menos jogador B. Valores ausentes aparecem como —. Os atributos não são uma classificação geral nem uma recomendação automática de contratação.</p>';
}
let scoutingClub='all',scoutingPosition='all',scoutingAttribute='Velocidade máxima',scoutingLimit='20',scoutingSearch='';
const scoutingPositions={GK:'Goleiro',CWP:'Líbero',CB:'Zagueiro',SB:'Lateral',DMF:'Volante',WB:'Ala',CMF:'Meia central',SMF:'Meia lateral',AMF:'Meia ofensivo',WF:'Ponta',SS:'Segundo atacante',CF:'Centroavante'};
function scoutingNormalize(s){return String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').trim();}
function scoutingRanking(players,attribute,clubId,position,search){
 const query=scoutingNormalize(search);
 const eligible=players.filter(p=>p.is_active!==false&&(clubId==='all'||p.club_id===clubId)&&(position==='all'||p.position===position)&&(!query||scoutingNormalize(p.name).includes(query)));
 const rows=eligible.map(p=>({p,value:comparisonAttribute(p,attribute)})).filter(x=>x.value!==null).sort((a,b)=>b.value-a.value||a.p.name.localeCompare(b.p.name,'pt-BR')||String(a.p.id).localeCompare(String(b.p.id)));
 let last=null,rank=0;
 rows.forEach((row,i)=>{if(row.value!==last)rank=i+1;row.rank=rank;last=row.value;});
 return {rows,eligible:eligible.length,missing:eligible.length-rows.length};
}
function playerScoutingView(){
 const players=comparablePlayers(),clubs=activeClubs().filter(c=>players.some(p=>p.club_id===c.id)).slice().sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
 const title=sectionTitle('Central de análise de jogadores','Encontre os destaques da liga por atributo real do PES 2011.');
 if(!players.length)return title+notice('Nenhum jogador ativo disponível.');
 if(scoutingClub!=='all'&&!clubs.some(c=>c.id===scoutingClub))scoutingClub='all';
 const positions=Object.keys(scoutingPositions).filter(pos=>players.some(p=>p.position===pos));
 if(scoutingPosition!=='all'&&!positions.includes(scoutingPosition))scoutingPosition='all';
 if(!pesAttributeGroups.some(([,keys])=>keys.includes(scoutingAttribute)))scoutingAttribute='Velocidade máxima';
 const option=(value,label,current)=>'<option value="'+htmlEscape(value)+'" '+(value===current?'selected':'')+'>'+htmlEscape(label)+'</option>';
 const ranked=scoutingRanking(players,scoutingAttribute,scoutingClub,scoutingPosition,scoutingSearch);
 const limit=scoutingLimit==='all'?ranked.rows.length:Number(scoutingLimit);
 const cutoff=ranked.rows[Math.min(limit,ranked.rows.length)-1]?.value;
 const shown=ranked.rows.filter((r,i)=>i<limit||r.value===cutoff);
 const leaders=ranked.rows.length?ranked.rows.filter(r=>r.rank===1):[];
 const leaderLabel=leaders.length===1?leaders[0].p.name:leaders.length>1?leaders.length+' empatados na liderança':'—';
 const filters='<section class="panel"><header class="panel-head"><h3>Filtros de análise</h3></header><div class="panel-body"><div class="form-grid"><label>Clube<select id="scoutingClub">'+option('all','Todos os clubes',scoutingClub)+clubs.map(c=>option(c.id,c.name,scoutingClub)).join('')+'</select></label><label>Posição<select id="scoutingPosition">'+option('all','Todas as posições',scoutingPosition)+positions.map(pos=>option(pos,scoutingPositions[pos]+' ('+pos+')',scoutingPosition)).join('')+'</select></label><label>Atributo<select id="scoutingAttribute">'+pesAttributeGroups.map(([group,keys])=>'<optgroup label="'+htmlEscape(group)+'">'+keys.map(key=>option(key,key,scoutingAttribute)).join('')+'</optgroup>').join('')+'</select></label><label>Exibir<select id="scoutingLimit">'+[['20','Top 20'],['50','Top 50'],['all','Todos']].map(([v,label])=>option(v,label,scoutingLimit)).join('')+'</select></label></div><label>Buscar pelo nome<input id="scoutingSearch" type="search" placeholder="Nome do jogador" value="'+htmlEscape(scoutingSearch)+'"></label><div class="button-row"><button type="button" class="button xsmall" data-action="resetScouting">Limpar filtros</button></div></div></section>';
 const summary=statsTiles([[ranked.eligible,'Jogadores no filtro'],[ranked.rows.length,'Com nota disponível'],[leaders[0]?.value??'—','Maior nota'],[leaderLabel,'Liderança']]);
 const valueColor=v=>v>=90?'#4ade80':v>=80?'#a3e635':v>=70?'#facc15':'#fb923c';
 const table='<section class="panel"><header class="panel-head"><h3>'+htmlEscape(scoutingAttribute)+' • Ranking técnico</h3><span class="muted small">'+shown.length+' de '+ranked.rows.length+'</span></header><div class="table-overflow"><table><thead><tr><th>Pos.</th><th>Jogador</th><th>Clube</th><th>Posição</th><th>Nota (1–99)</th></tr></thead><tbody>'+shown.map(({p,rank,value})=>'<tr><td><strong>'+rank+'º</strong></td><td>'+playerProfileLink(p)+'</td><td>'+team(p.club_id,true)+'</td><td>'+htmlEscape(p.position||'—')+'</td><td><strong style="color:'+valueColor(value)+'">'+value+'</strong><div aria-hidden="true" style="width:72px;max-width:100%;height:6px;background:#ffffff18;border-radius:5px;margin-top:4px"><div style="width:'+value+'%;height:100%;background:'+valueColor(value)+';border-radius:5px"></div></div></td></tr>').join('')+'</tbody></table></div>'+(shown.length?'':notice('Nenhum jogador com esse atributo nos filtros selecionados.'))+'</section>';
 return title+filters+summary+table+(ranked.missing?notice(ranked.missing+' jogador(es) sem nota válida neste atributo não entram no ranking.'):'')+'<p class="muted small">Ordem decrescente pela nota do atributo selecionado; empates ocupam a mesma colocação e são mantidos no corte Top 20/50. Somente jogadores ativos. Os valores vêm do save e não representam o overall nem uma avaliação geral de qualidade. Compare preferencialmente atletas da mesma posição.</p>';
}
let movementClub='all',movementSource='all',movementSearch='';
function transferHistoryRows(rows,clubId='all',source='all',search=''){
 const query=scoutingNormalize(search);
 return rows.filter(x=>(clubId==='all'||x.from_club_id===clubId||x.to_club_id===clubId)&&(source==='all'||x.source===source)&&(!query||scoutingNormalize(x.player_name).includes(query))).slice().sort((a,b)=>String(b.save_date||b.recorded_at||'').localeCompare(String(a.save_date||a.recorded_at||''))||String(a.player_name).localeCompare(String(b.player_name),'pt-BR')||String(a.id).localeCompare(String(b.id)));
}
function movementDate(x){return x.source==='save_import'?fmt(x.save_date):transferWindowDate(x.recorded_at);}
function movementLabel(x){return x.source==='save_import'?'Importação do save':'Homologação no aplicativo';}
function movementTable(rows,includePlayer=true){
 return '<div class="table-overflow"><table><thead><tr><th>Data de referência</th>'+(includePlayer?'<th>Jogador</th>':'')+'<th>Origem</th><th>Destino</th><th>Registro</th></tr></thead><tbody>'+rows.map(x=>'<tr><td>'+htmlEscape(movementDate(x))+'</td>'+(includePlayer?'<td><button type="button" class="link-button" data-action="playerProfile" data-id="'+htmlEscape(x.player_id)+'">'+htmlEscape(x.player_name)+'</button></td>':'')+'<td>'+htmlEscape(x.from_club_name)+'</td><td>'+htmlEscape(x.to_club_name)+'</td><td>'+htmlEscape(movementLabel(x))+'</td></tr>').join('')+'</tbody></table></div>'+(rows.length?'':notice('Nenhuma movimentação encontrada.'));
}
function transferHistoryView(){
 const all=data.transfer_history||[],rows=transferHistoryRows(all,movementClub,movementSource,movementSearch);
 const clubs=data.clubs.filter(c=>all.some(x=>x.from_club_id===c.id||x.to_club_id===c.id)).slice().sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
 const option=(value,label,current)=>'<option value="'+htmlEscape(value)+'" '+(value===current?'selected':'')+'>'+htmlEscape(label)+'</option>';
 return sectionTitle('Histórico de transferências','Movimentações conciliadas do PES e transferências oficiais homologadas.')+statsTiles([[all.length,'Movimentações registradas'],[all.filter(x=>x.source==='save_import').length,'Importadas do PES'],[all.filter(x=>x.source==='homologation').length,'Homologadas'],[new Set(all.map(x=>x.player_id)).size,'Atletas movimentados']])+
 '<section class="panel"><div class="panel-body"><div class="form-grid"><label>Clube (origem ou destino)<select id="movementClub">'+option('all','Todos os clubes',movementClub)+clubs.map(c=>option(c.id,c.name,movementClub)).join('')+'</select></label><label>Tipo de registro<select id="movementSource">'+[['all','Todos'],['save_import','Importações do PES'],['homologation','Homologações oficiais']].map(([v,l])=>option(v,l,movementSource)).join('')+'</select></label></div><label>Buscar jogador<input id="movementSearch" type="text" value="'+htmlEscape(movementSearch)+'" placeholder="Nome do jogador"></label><div class="button-row"><button type="button" class="button xsmall" data-action="resetMovementFilters">Limpar filtros</button></div></div></section>'+
 '<section class="panel"><header class="panel-head"><h3>Movimentações</h3><span class="muted small">'+rows.length+' registros</span></header>'+movementTable(rows)+'</section><p class="muted small">Nas importações, a data é a referência do save, não a data exata da negociação. Trocas homologadas geram um registro por atleta. Testes e propostas pendentes ou recusadas não integram este histórico. Os nomes de clubes e jogadores são preservados conforme o registro original.</p>';
}
function playerMovementHistory(p){const rows=transferHistoryRows((data.transfer_history||[]).filter(x=>x.player_id===p.id));return '<section class="panel" style="margin:12px 0"><header class="panel-head"><h3>Trajetória na COPOLLGA</h3></header>'+movementTable(rows,false)+'</section>';}
function playerProfileLink(p){return '<button type="button" class="link-button" style="text-align:left;white-space:normal;font-weight:700" data-action="playerProfile" data-id="'+htmlEscape(p.id)+'" title="Consultar ficha técnica">'+htmlEscape(p.name)+'</button>';}
function playerProfileHtml(p){
 const attrs=p.pes_attributes&&typeof p.pes_attributes==='object'?p.pes_attributes:{};
 const date=p.pes_attributes_date?fmt(p.pes_attributes_date):'';
 const stat=(label)=>{
  const v=attrs[label],valid=Number.isInteger(v)&&v>=1&&v<=99;
  const color=valid?(v>=90?'#22c55e':v>=80?'#84cc16':v>=70?'#eab308':'#f97316'):'#64748b';
  return '<div style="margin:9px 0"><div style="display:flex;align-items:center;justify-content:space-between;gap:10px"><span>'+htmlEscape(label)+'</span><strong>'+ (valid?v:'—')+'</strong></div><div aria-hidden="true" style="height:7px;border-radius:8px;background:#ffffff18;overflow:hidden;margin-top:4px"><div style="height:100%;width:'+(valid?v:0)+'%;background:'+color+';border-radius:8px"></div></div></div>';
 };
 return '<h2>Ficha técnica • '+htmlEscape(p.name)+'</h2><div class="button-row" style="margin-top:0">'+crest(p.club_id,'large')+'<div><strong>'+htmlEscape(club(p.club_id).name)+'</strong><p class="muted small">Posição: '+htmlEscape(p.position||'—')+' • Camisa: '+htmlEscape(p.shirt_no??'—')+'</p><p class="muted small">ID PES: '+htmlEscape(p.pes_player_id??'—')+' • '+(p.is_active===false?'Inativo':'Ativo')+'</p></div></div><p><strong>Overall:</strong> '+htmlEscape(p.overall??'Não validado')+'</p>'+
 (Object.keys(attrs).length?'<p class="muted small">Atributos individuais do PES 2011'+(date?' • Save de '+htmlEscape(date):'')+'. Escala de 1 a 99. O overall não é calculado por esta ficha.</p>'+pesAttributeGroups.map(([title,labels])=>'<section class="panel" style="margin:12px 0"><header class="panel-head"><h3>'+htmlEscape(title)+'</h3></header><div class="panel-body">'+labels.map(stat).join('')+'</div></section>').join(''):'<p class="muted">Atributos ainda não importados para este jogador.</p>');
}
function openPlayerProfile(id){const p=data.players.find(x=>x.id===id);if(p)modal(playerProfileHtml(p)+playerMovementHistory(p));}
function editPlayer(id){const p=data.players.find(x=>x.id===id);if(!p)return;modal(`<h2>Editar atleta</h2><p class="muted">${htmlEscape(p.name)} • ${htmlEscape(club(p.club_id).name)}</p><form id="playerForm"><input name="id" type="hidden" value="${p.id}"/><label>Posição<input name="position" placeholder="Ex.: ZAG, MEI, ATA" value="${htmlEscape(p.position||'')}"/></label><div class="form-grid"><label>Camisa<input name="shirt" type="number" min="1" max="99" value="${p.shirt_no??''}" /></label><label>Overall<input name="overall" type="number" min="1" max="99" value="${p.overall??''}" /></label></div><button class="button gold block">Salvar atleta</button></form>`);}
function editGoals(id){const m=data.matches.find(x=>x.id===id);if(!m||m.status!=='finalizada')return;goalClub=m.home_club_id;
const goalsFor=(x)=>data.match_goals.filter(g=>g.match_id===id&&g.club_id===x).map(g=>`${htmlEscape(player(g.player_id).name)} ${g.goals}`).join(' · ')||'—';
const playersFor=goalPlayersFor(id,goalClub);
modal(`<h2>Artilheiros da partida</h2><p class="muted">${htmlEscape(club(m.home_club_id).name)} ${m.home_goals} × ${m.away_goals} ${htmlEscape(club(m.away_club_id).name)}</p><p class="muted small">${htmlEscape(club(m.home_club_id).abbr)}: ${goalsFor(m.home_club_id)}<br/>${htmlEscape(club(m.away_club_id).abbr)}: ${goalsFor(m.away_club_id)}</p><form id="goalForm"><input type="hidden" name="match" value="${id}"/><label>Clube<select id="goalClub" name="club"><option value="${m.home_club_id}">${htmlEscape(club(m.home_club_id).name)}</option><option value="${m.away_club_id}">${htmlEscape(club(m.away_club_id).name)}</option></select></label><label>Jogador<select name="player" id="goalPlayer">${playersFor.map(p=>`<option value="${p.id}">${htmlEscape(p.name)}</option>`).join('')}</select></label><label>Gols marcados<input type="number" name="goals" min="1" max="30" value="1" required/></label><button class="button gold block">Salvar gols deste jogador</button></form><p class="muted small">Para remover um registro já lançado, use o botão Apagar abaixo.</p><div class="goal-tags">${data.match_goals.filter(g=>g.match_id===id).map(g=>`<button class="button xsmall" data-action="deleteGoal" data-match="${id}" data-player="${g.player_id}">Apagar ${htmlEscape(player(g.player_id).name)} (${g.goals})</button>`).join('')}</div>`);}

async function loadData(shouldRender=true){if(!sb||!currentUser)return;if(busy)return;busy=true;
 try{
 const {data:own,error:ownError}=await sb.from('profiles').select('id,is_admin,access_status').eq('id',currentUser.id).single();
 if(ownError)throw new Error('Acesso: '+ownError.message);
 accessState=own&&(own.is_admin||own.access_status==='approved')?'approved':own?.access_status==='denied'?'denied':'pending';
 if(accessState!=='approved'){data={profiles:[],clubs:[],players:[],tournaments:[],tournament_entries:[],matches:[],match_goals:[],transfer_offers:[],group_standings:[]};accessRequests=[];if(shouldRender)render();return;}
 const names=['profiles','clubs','players','tournaments','tournament_entries','matches','match_goals','transfer_offers','group_standings','special_cups','unified_official_ranking','transfer_window','transfer_history'];
 const results=await Promise.all(names.map(name=>sb.from(name).select('*')));
 results.forEach((res,i)=>{if(res.error)throw new Error(`${names[i]}: ${res.error.message}`);});
 const next={};names.forEach((name,i)=>next[name]=results[i].data||[]);
 data=next;
 coachEmailStatus={};accessRequests=[];
 if(next.profiles.some(p=>p.id===currentUser.id&&p.is_admin)){
  const {data:requests,error:requestError}=await sb.rpc('admin_access_requests');
  if(requestError)inform('Não foi possível carregar pedidos: '+requestError.message,'error');
  else accessRequests=requests||[];
  const {data:statuses,error:statusError}=await sb.rpc('admin_coach_email_status');
  if(statusError)inform('Não foi possível verificar a confirmação dos e-mails: '+statusError.message,'error');
  else for(const row of statuses||[])coachEmailStatus[row.user_id]=row.confirmed;
 }
 data.tournaments.sort((a,b)=>(b.event_date||'').localeCompare(a.event_date||'')||b.created_at.localeCompare(a.created_at));
 if(!tournament())selectedTournament=data.tournaments[0]?.id||null;
 if(shouldRender)render();
 }catch(error){if(!$('#toast')){appRoot().innerHTML=`<main class="setup-page"><h2>Falha ao conectar ao banco</h2><p>${htmlEscape(error.message)}</p><p>Confira se o SQL foi executado e se a chave pública corresponde a este projeto.</p><button class="button" onclick="location.reload()">Tentar novamente</button></main>`;}else inform('Falha ao consultar o banco: '+error.message,'error');}
 finally{busy=false;}
}
function authErrorMessage(error){
 if(error?.code==='email_not_confirmed')return 'E-mail não confirmado. Verifique o link mais recente ou clique em Reenviar confirmação.';
 if(error?.code==='over_email_send_rate_limit'||error?.status===429)return 'Muitas solicitações de e-mail. Aguarde alguns minutos antes de tentar novamente.';
 if(error?.code==='invalid_credentials')return 'E-mail ou senha incorretos. Confira seus dados.';
 return error?.message||'Não foi possível realizar a autenticação.';
}
async function requestPasswordReset(){
 const form=$('#authForm'),email=form?.elements.email.value.trim();
 if(!email||!form.elements.email.checkValidity())return inform('Informe seu e-mail no campo acima antes de solicitar a recuperação.','error');
 const button=document.querySelector('[data-action="forgotPassword"]');
 if(button)button.disabled=true;
 try{
  const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:window.location.origin+window.location.pathname});
  if(error)throw error;
  inform('Se o endereço estiver cadastrado, você receberá instruções para criar outra senha. Verifique também o spam.');
 }catch(error){inform(authErrorMessage(error),'error');}
 finally{if(button)button.disabled=false;}
}
async function saveNewPassword(form){
 const password=form.elements.newPassword.value,confirmation=form.elements.confirmPassword.value;
 if(password.length<8)return inform('A senha deve ter pelo menos 8 caracteres.','error');
 if(password!==confirmation)return inform('As duas senhas precisam ser iguais.','error');
 const button=form.querySelector('button[type="submit"]');if(button)button.disabled=true;
 try{
  const {error}=await sb.auth.updateUser({password});
  if(error)throw error;
  recoveryMode=false;
  const {error:signOutError}=await sb.auth.signOut();
  if(signOutError)throw signOutError;
  currentUser=null;renderAuth();inform('Senha atualizada! Entre com seu e-mail e sua nova senha.');
 }catch(error){inform(authErrorMessage(error),'error');}
 finally{if(button)button.disabled=false;}
}
async function resendConfirmation(){
 const form=$('#authForm'), email=form?.elements.email.value.trim();
 if(!email||!form.elements.email.checkValidity())return inform('Informe um e-mail válido no campo acima antes de solicitar a confirmação.','error');
 const button=document.querySelector('[data-action="resendConfirmation"]');
 if(button)button.disabled=true;
 try{
  const {error}=await sb.auth.resend({type:'signup',email,options:{emailRedirectTo:window.location.origin+window.location.pathname}});
  if(error)throw error;
  inform('Solicitação recebida. Se a conta estiver pendente, verifique o e-mail mais recente e a pasta de spam.');
 }catch(error){inform(authErrorMessage(error),'error');}
 finally{if(button)button.disabled=false;}
}
async function handleAuthentication(form){const mode=form.elements.authMode.value;
const email=form.elements.email.value.trim(), password=form.elements.password.value;
if(!email||password.length<6)return inform('Preencha e-mail e senha de pelo menos 6 caracteres.','error');
if(mode==='signup'&&password.length<8)return inform('Para criar uma conta, use uma senha de pelo menos 8 caracteres.','error');
try{if(mode==='signup'){
 const displayName=form.elements.displayName.value.trim();if(!displayName)return inform('Informe seu nome.','error');
 const {data:result,error}=await sb.auth.signUp({email,password,options:{data:{display_name:displayName},emailRedirectTo:window.location.origin+window.location.pathname}});if(error)throw error;
 inform('Cadastro solicitado! Confirme seu e-mail e aguarde aprovação da administração.');
}else{const {data:result,error}=await sb.auth.signInWithPassword({email,password});if(error)throw error;currentUser=result.user;await loadData();}
}catch(e){inform(authErrorMessage(e),'error');}}
async function request(fn,successText){try{const result=await fn();if(result?.error)throw result.error;await loadData();if(successText)inform(successText);return result?.data ?? true;}catch(e){inform(e.message,'error');return null;}}
async function saveResult(form){const m=data.matches.find(x=>x.id===form.elements.id.value);if(!m)return;const h=Number(form.elements.home.value),a=Number(form.elements.away.value);
if(!Number.isInteger(h)||!Number.isInteger(a)||h<0||a<0||h>99||a>99)return inform('Informe placares entre 0 e 99.','error');
const tied=h===a&&m.stage!=='grupos';const ph=form.elements.homepen?.value,pa=form.elements.awaypen?.value;
if(tied&&(ph===''||pa===''||Number(ph)===Number(pa)))return inform('Em empate eliminatório, informe pênaltis diferentes.','error');
// Não permitir placar menor que gols de atletas já registrados.
const claimed=(cid)=>data.match_goals.filter(x=>x.match_id===m.id&&x.club_id===cid).reduce((n,g)=>n+g.goals,0);
if(h<claimed(m.home_club_id)||a<claimed(m.away_club_id))return inform('O placar não pode ser menor que os gols atribuídos aos atletas.','error');
const result=await request(()=>sb.from('matches').update({home_goals:h,away_goals:a,home_pen:tied?Number(ph):null,away_pen:tied?Number(pa):null,status:'finalizada'}).eq('id',m.id).select('id').single(),'Placar salvo e sincronizado.');if(result!==null){closeModal();}
}
async function createTourney(form){const checked=[...form.querySelectorAll('input[name="clubs"]:checked')].map(x=>x.value);if(!checked.every(id=>activeClubs().some(c=>c.id===id)))return inform('Selecione somente clubes ativos.','error');if(checked.length<4||checked.length>10)return inform('Selecione de 4 a 10 clubes.','error');
const name=form.elements.name.value.trim(),eventDate=form.elements.date.value;const isTest=form.elements.mode.value!=='official';
if(!isTest&&!confirm('CONFIRMAR CAMPEONATO OFICIAL? Os resultados contarão no ranking 5/3/2. Clique em OK somente se esta for uma edição real.'))return;
if(!name||!eventDate)return inform('Informe nome e data.','error');
const value=await request(()=>sb.rpc('create_copollga_tournament_in_mode',{p_name:name,p_date:eventDate,p_clubs:checked,p_is_test:isTest}),isTest?'Simulação criada; não conta no ranking oficial.':'Campeonato OFICIAL criado; resultados contarão no ranking.');if(value){selectedTournament=value;localStorage.setItem(storageTournament,value);page='matches';render();}}
async function advance(){const t=tournament();if(!t)return;await request(()=>sb.rpc('advance_copollga_tournament',{p_tid:t.id}),'Próxima fase gerada.');}
async function offer(form){if(!transferWindowOpen())return inform('Janela de transferências fechada.','error');const from=isAdmin()?form.elements.from.value:myClubs()[0]?.id;const to=form.elements.to.value;
const playerId=form.elements.player.value;const swap=form.elements.swap.value||null;
if(!from||!to||from===to||!playerId||!activeClubs().some(c=>c.id===from)||!activeClubs().some(c=>c.id===to))return inform('Selecione clubes ativos distintos e um jogador.','error');
if(!activeOfferPlayers({from_club_id:from,to_club_id:to,player_id:playerId,swap_player_id:swap}))return inform('Selecione atletas dos elencos ativos.','error');
 await request(()=>sb.from('transfer_offers').insert({from_club_id:from,to_club_id:to,player_id:playerId,swap_player_id:swap,created_by:currentUser.id,status:'pendente'}),'Proposta enviada ao outro técnico.');}
function textReport(){const t=tournament();if(!t)return 'COPOLLGA — sem campeonatos cadastrados';let s=`🏆 COPOLLGA • ${t.name}\n${modeLabel(t)}\n📅 ${fmt(t.event_date)}\n\n`;
for(const g of ['A','B']){s+=`GRUPO ${g}\n`;data.group_standings.filter(x=>x.tournament_id===t.id&&x.group_code===g).sort((a,b)=>a.placing-b.placing).forEach(x=>s+=`${x.placing}º ${x.club_name}: ${x.points} pts (${x.gd>=0?'+':''}${x.gd} SG)\n`);s+='\n';}
for(const m of data.matches.filter(x=>x.tournament_id===t.id))s+=`${stageNames[m.stage]}: ${club(m.home_club_id).abbr} ${m.status==='finalizada'?m.home_goals:'-'} x ${m.status==='finalizada'?m.away_goals:'-'} ${club(m.away_club_id).abbr}${m.home_pen!=null?` (pên. ${m.home_pen}-${m.away_pen})`:''}\n`;
return s+'\n🥇 5 pts • 🥈 3 pts • 🥉 2 pts\n🍽️ Quem perde a Copa-Louça lava a louça!';}
async function share(){const s=textReport();try{if(navigator.share){await navigator.share({title:'COPOLLGA — resultados',text:s});return;}await navigator.clipboard.writeText(s);inform('Resumo copiado para compartilhar no WhatsApp.');}catch(e){if(e.name!=='AbortError')inform('Não foi possível compartilhar: '+e.message,'error');}}

document.addEventListener('click',async event=>{const btn=event.target.closest('[data-action]');if(!btn)return;const action=btn.dataset.action;
// The modal backdrop closes only when directly clicked. Inner controls must bubble to the delegated handler.
if(action==='closeModal'&&btn.classList.contains('modal-overlay')&&event.target!==btn)return;
if(action==='togglePassword'){
 const field=document.getElementById(btn.dataset.target);
 if(!field||!['password','text'].includes(field.type))return;
 const showing=field.type==='password';
 field.type=showing?'text':'password';
 btn.setAttribute('aria-pressed',String(showing));
 btn.setAttribute('aria-label',showing?'Ocultar senha':'Mostrar senha');
 btn.title=showing?'Ocultar senha':'Mostrar senha';
 btn.innerHTML=showing?eyeClosedIcon:eyeOpenIcon;
 field.focus({preventScroll:true});
 return;
}
if(currentUser&&accessState!=='approved'&&!['logout','refreshAccess'].includes(action))return;
try{switch(action){
 case 'nav':page=btn.dataset.page;mobileMenuOpen=false;render();break;
 case 'archive2026Tab':archive2026Tab=btn.dataset.tab||'resumo';render();break;
 case 'mobileMenu':mobileMenuOpen=!mobileMenuOpen;render();break;
 case 'mobileTextSize':mobileExtraLarge=!mobileExtraLarge;localStorage.setItem(storageMobileExtraLarge,String(mobileExtraLarge));document.documentElement.classList.toggle('copollga-mobile-extra-large',mobileExtraLarge);render();break;
 case 'openNotice':offerStatusFilter=['pendente','aceita','homologada','recusada'].includes(btn.dataset.status)?btn.dataset.status:'all';page='offers';render();break;
 case 'logout':await sb.auth.signOut();currentUser=null;renderAuth();break;
 case 'refresh':await loadData();inform('Dados atualizados.');break;
 case 'refreshAccess':await loadData();if(accessState!=='approved')inform('Sua solicitação ainda não foi aprovada.');break;
 case 'reviewAccess':{
  if(!isAdmin())return inform('Apenas administradores podem aprovar.','error');
  const d=btn.dataset.decision,u=btn.dataset.id,p=accessRequests.find(x=>x.user_id===u);
  if(!p||!['approved','denied'].includes(d))return;
  if(d==='denied'&&!confirm('Recusar solicitação de '+p.display_name+'?'))return;
  await request(()=>sb.rpc('review_copollga_access',{p_user:u,p_decision:d}),d==='approved'?'Acesso aprovado!':'Solicitação recusada.');
  break;
 }
 case 'copyInvite':{
   if(!isAdmin()){inform('Somente a administração pode compartilhar o convite.','error');break;}
   const invitation=['⚽ COPOLLGA — A LIGA É NOSSA! 🏆','','O aplicativo recebe solicitações de acesso, que precisam da aprovação do administrador.','🔗 https://copollga.com.br','','1. Clique em Criar conta e cadastre seu e-mail e senha.','2. Confirme seu e-mail pela mensagem recebida (veja o spam, se necessário).','3. Volte ao aplicativo e clique em Entrar.','4. Aguarde a aprovação do administrador. Depois seu clube será vinculado.','','Estamos testando as funções com os participantes. Não compartilhe sua senha.'].join('\n');
   try{await navigator.clipboard.writeText(invitation);inform('Convite copiado! Cole no grupo dos participantes.');}
   catch{inform('O navegador não permitiu copiar. Use o convite enviado pelo administrador no grupo.','error');}
   break;
  }

 case 'testMailjet':{
  if(!isAdmin())return inform('Somente administradores podem fazer esse teste.','error');
  const testButton=btn;
  testButton.disabled=true;
  testButton.textContent='Enviando teste…';
  try{
   const {data:mailResult,error:mailError}=await sb.functions.invoke('copollga-email',{body:{action:'test'}});
   if(mailError||!mailResult?.ok)throw new Error(mailResult?.error||'Não foi possível enviar. Consulte os logs da função no Supabase.');
   inform('E-mail de teste aceito pela Mailjet! Confira a caixa de entrada e o spam.');
  }catch(err){
   inform('Teste de e-mail: '+(err?.message||'falha inesperada'),'error');
  }finally{
   testButton.disabled=false;
   testButton.textContent='Enviar e-mail de teste';
  }
  break;
 }
 case 'pickTourney':selectedTournament=btn.dataset.id;localStorage.setItem(storageTournament,selectedTournament);page='matches';render();break;
 case 'club':selectedClub=btn.dataset.id;playerSearch='';render();break;
 case 'coachPanelRoster':{const selected=(isAdmin()?data.clubs:myClubs()).find(c=>c.id===coachPanelClubId);if(selected){selectedClub=selected.id;playerSearch='';page='clubs';render();}break;}
 case 'coachPanelHistory':{const selected=(isAdmin()?data.clubs:myClubs()).find(c=>c.id===coachPanelClubId);if(selected){historyClubId=selected.id;historyMode=coachPanelMode;page='history';render();}break;}
 case 'coachPanelAgenda':{const selected=(isAdmin()?data.clubs:myClubs()).find(c=>c.id===coachPanelClubId);if(selected){agendaClubId=selected.id;agendaMode=coachPanelMode;agendaStatus='pending';page='agenda';render();}break;}
 case 'coachPanelMode':if(['official','test','all'].includes(btn.dataset.mode)){coachPanelMode=btn.dataset.mode;render();}break;
 case 'agendaMode':if(['official','test','all'].includes(btn.dataset.mode)){agendaMode=btn.dataset.mode;render();}break;
 case 'agendaStatus':if(['pending','finished','all'].includes(btn.dataset.status)){agendaStatus=btn.dataset.status;render();}break;
 case 'agendaOpenTournament':if(data.tournaments.some(t=>t.id===btn.dataset.id)){selectedTournament=btn.dataset.id;localStorage.setItem(storageTournament,selectedTournament);page='matches';mobileMenuOpen=false;render();}break;
 case 'compareMode':if(['official','test','all'].includes(btn.dataset.mode)){compareMode=btn.dataset.mode;render();}break;
 case 'rivalryMode':if(['official','test','all'].includes(btn.dataset.mode)){rivalryMode=btn.dataset.mode;render();}break;
 case 'viewRivalry':if(btn.dataset.a!==btn.dataset.b&&data.clubs.some(c=>c.id===btn.dataset.a)&&data.clubs.some(c=>c.id===btn.dataset.b)){compareClubA=btn.dataset.a;compareClubB=btn.dataset.b;compareMode=rivalryMode;page='compare';render();}break;
 case 'advance':if(confirm('Gerar a próxima fase com base nos resultados lançados?'))await advance();break;
 case 'score':editScore(btn.dataset.id);break;
 case 'specialScore':openSpecialScore(btn.dataset.id,Number(btn.dataset.leg));break;
 case 'deleteSpecialScore':{
  if(!isAdmin())return inform('Somente o administrador pode apagar placares.','error');
  const cup=specialCupData(),f=cup?.fixtures.find(x=>x.id===btn.dataset.id);
  const leg=Number(btn.dataset.leg),match=cup?.scores?.[btn.dataset.id]?.['leg'+leg];
  if(!f||!match)return inform('Este placar não existe mais. Atualize o torneio.','error');
  if(!confirm('Apagar o placar da '+f.name+' ('+(f.legs===2?(leg===1?'ida':'volta'):'jogo único')+') e todos os goleadores vinculados? Esta ação não pode ser desfeita.'))break;
  await request(()=>sb.rpc('delete_special_cup_score',{p_cup:cup.id,p_fixture:f.id,p_leg:leg}),'Placar e autores dos gols excluídos.');
  break;
 }
 case 'specialScorers':openSpecialScorers(btn.dataset.id,Number(btn.dataset.leg));break;
 case 'addSpecialScorer':appendSpecialScorer(btn.dataset.side);break;
 case 'removeSpecialScorer':btn.closest('.special-scorer-row')?.remove();break;
 case 'specialFinish':{
  const cup=specialCupData();if(!cup||!isAdmin())break;
  if(!cup.fixtures.every(f=>cup.scores?.[f.id]?.winner)){inform('Ainda existem disputas sem resultado. É necessário concluir todos os confrontos, incluindo a Copa Louça e o 3º lugar.','error');break;}
  if(!confirm('Concluir oficialmente o Torneio de Encerramento 2026 e bloquear alterações de placares?'))break;
  await request(()=>sb.rpc('finish_special_cup',{p_cup:cup.id}),'Torneio especial concluído!');
  break;
 }
 case 'playerProfile':openPlayerProfile(btn.dataset.id);break;
 case 'clearRosterPreview':if(isAdmin()){importDraft=null;render();}break;
 case 'resetMovementFilters':movementClub='all';movementSource='all';movementSearch='';render();break;
 case 'resetScouting':scoutingClub='all';scoutingPosition='all';scoutingAttribute='Velocidade máxima';scoutingLimit='20';scoutingSearch='';render();break;
 case 'swapPlayerCompare':[comparePlayerA,comparePlayerB]=[comparePlayerB,comparePlayerA];[comparePlayerClubA,comparePlayerClubB]=[comparePlayerClubB,comparePlayerClubA];render();break;
 case 'editPlayer':editPlayer(btn.dataset.id);break;
 case 'goal':editGoals(btn.dataset.id);break;
 case 'closeModal':closeModal();break;
 case 'share':await share();break;
 case 'offerFilter':offerStatusFilter=btn.dataset.status;render();break;
 case 'statsMode':if(['official','test','all'].includes(btn.dataset.mode)){statsMode=btn.dataset.mode;render();}break;
 case 'clubHistory':if(data.clubs.some(c=>c.id===btn.dataset.id)){historyClubId=btn.dataset.id;historyMode=page==='stats'?statsMode:page==='compare'?compareMode:'official';page='history';render();}break;
 case 'historyMode':if(['official','test','all'].includes(btn.dataset.mode)){historyMode=btn.dataset.mode;render();}break;
 case 'recordsMode':if(['official','test','all'].includes(btn.dataset.mode)){recordsMode=btn.dataset.mode;render();}break;
 case 'championsMode':if(['official','test','all'].includes(btn.dataset.mode)){championsMode=btn.dataset.mode;render();}break;
  case 'respondOffer':{
  const proposal=data.transfer_offers.find(o=>o.id===btn.dataset.id);
  if(!proposal||proposal.status!=='pendente')return inform('Esta proposta não está mais pendente. Atualize os dados.','error');
  const accept=btn.dataset.accept==='true';
  if(accept&&!transferWindowOpen())return inform('Janela de transferências fechada.','error');
  if(accept&&!activeOfferPlayers(proposal))return inform('Proposta com jogador fora do elenco ativo. Recuse a proposta desatualizada.','error');
  const actionLabel=accept?'Aceitar':'Recusar';
  if(!confirm(actionLabel+' proposta de '+player(proposal.player_id).name+' ('+club(proposal.from_club_id).name+' → '+club(proposal.to_club_id).name+')?'+(accept?' A transferência ainda dependerá de homologação.':'')))break;
  await request(()=>sb.rpc('respond_transfer',{p_offer:proposal.id,p_accept:accept}),accept?'Proposta aceita. Aguarda homologação.':'Proposta recusada.');
  break;
 }
 case 'approveOffer':if(!transferWindowOpen())return inform('Janela de transferências fechada.','error');if(!activeOfferPlayers(data.transfer_offers.find(o=>o.id===btn.dataset.id)))return inform('Proposta desatualizada: jogador fora do elenco ativo.','error');if(confirm('Homologar e movimentar os jogadores entre os clubes?'))await request(()=>sb.rpc('homologate_transfer',{p_offer:btn.dataset.id}),'Transferência homologada.');break;
 case 'deleteGoal':if(confirm('Apagar este registro de gols?')){await request(()=>sb.from('match_goals').delete().eq('match_id',btn.dataset.match).eq('player_id',btn.dataset.player),'Gols apagados.');closeModal();}break;
 case 'resendConfirmation':await resendConfirmation();break;
  case 'forgotPassword':await requestPasswordReset();break;
  case 'authTab':{const signup=btn.dataset.tab==='signup';$('#authForm').elements.authMode.value=signup?'signup':'login';const passwordInput=$('#loginPassword');if(passwordInput){passwordInput.setAttribute('autocomplete',signup?'new-password':'current-password');passwordInput.minLength=signup?8:6;passwordInput.placeholder=signup?'Mínimo de 8 caracteres':'Mínimo de 6 caracteres';}$('#nameField').style.display=signup?'block':'none';document.querySelectorAll('.auth-tabs button').forEach(x=>x.classList.toggle('active',x===btn));$('#authForm button[type="submit"]').textContent=signup?'Criar minha conta':'Entrar na COPOLLGA';break;}
 }}catch(e){inform(e.message,'error');}
});

document.addEventListener('change',event=>{const target=event.target;if(target.id==='agendaClubSelect'){if(target.value==='all'||data.clubs.some(c=>c.id===target.value)){agendaClubId=target.value;render();}}
else if(target.id==='awardScope'){if(['archive','special','club'].includes(target.value)){awardScope=target.value;render();}}
else if(target.id==='awardYear'){if(/^\d{4}$/.test(target.value)){awardYear=target.value;render();}}
else if(target.id==='trophyScope'){if(['archive','special','club'].includes(target.value)){trophyScope=target.value;trophySubject='';render();}}
else if(target.id==='trophySubject'){trophySubject=target.value;render();}
else if(target.id==='movementClub'){movementClub=target.value;render();}
else if(target.id==='movementSource'){movementSource=target.value;render();}
else if(target.id==='scoutingClub'){scoutingClub=target.value;render();}
else if(target.id==='scoutingPosition'){scoutingPosition=target.value;render();}
else if(target.id==='scoutingAttribute'){if(pesAttributeGroups.some(([,keys])=>keys.includes(target.value))){scoutingAttribute=target.value;render();}}
else if(target.id==='scoutingLimit'){if(['20','50','all'].includes(target.value)){scoutingLimit=target.value;render();}}
else if(target.id==='comparePlayerClubA'){comparePlayerClubA=target.value;comparePlayerA='';render();}
else if(target.id==='comparePlayerClubB'){comparePlayerClubB=target.value;comparePlayerB='';render();}
else if(target.id==='comparePlayerA'){if(comparablePlayers().some(p=>p.id===target.value)&&target.value!==comparePlayerB){comparePlayerA=target.value;render();}}
else if(target.id==='comparePlayerB'){if(comparablePlayers().some(p=>p.id===target.value)&&target.value!==comparePlayerA){comparePlayerB=target.value;render();}}
else if(target.id==='compareClubA'){if(data.clubs.some(c=>c.id===target.value&&c.id!==compareClubB)){compareClubA=target.value;render();}}
else if(target.id==='compareClubB'){if(data.clubs.some(c=>c.id===target.value&&c.id!==compareClubA)){compareClubB=target.value;render();}}
else if(target.id==='coachPanelClubSelect'){if((isAdmin()?data.clubs:myClubs()).some(c=>c.id===target.value)){coachPanelClubId=target.value;render();}}
else if(target.id==='historyClubSelect'){if(data.clubs.some(c=>c.id===target.value)){historyClubId=target.value;render();}}
else if(target.id==='tournamentPicker'){selectedTournament=target.value;localStorage.setItem(storageTournament,selectedTournament);render();}
else if(target.id==='offerFrom'){offerFrom=target.value;offerTo=data.clubs.find(c=>c.id!==offerFrom)?.id;render();}
else if(target.id==='offerTo'){offerTo=target.value;render();}
else if(target.id==='goalClub'){const select=$('#goalPlayer');if(select)select.innerHTML=goalPlayersFor(target.form.elements.match.value,target.value).map(p=>`<option value="${p.id}">${htmlEscape(p.name)}</option>`).join('');}
});
document.addEventListener('input',event=>{if(event.target.id==='movementSearch'){movementSearch=event.target.value;const at=event.target.selectionStart;render();const next=$('#movementSearch');if(next){next.focus();if(at!==null)next.setSelectionRange(at,at);}}else if(event.target.id==='scoutingSearch'){scoutingSearch=event.target.value;const at=event.target.selectionStart;render();const next=$('#scoutingSearch');if(next){next.focus();if(at!==null)next.setSelectionRange(at,at);}}else if(event.target.id==='searchPlayers'){playerSearch=event.target.value;const at=event.target.selectionStart;render();const next=$('#searchPlayers');if(next){next.focus();next.setSelectionRange(at,at);}}});
document.addEventListener('submit',async event=>{const form=event.target;if(!(form instanceof HTMLFormElement))return;const formId=form.getAttribute('id')||'';if(!formId&&!form.dataset.form)return;event.preventDefault();
if(formId==='authForm'){await handleAuthentication(form);return;}
 if(formId==='resetPasswordForm'){await saveNewPassword(form);return;}
if(!currentUser||accessState!=='approved')return;
if(formId==='createTournamentForm'){await createTourney(form);return;}
if(formId==='scoreForm'){await saveResult(form);return;}
if(formId==='specialScoreForm'){await saveSpecialScore(form);return;}
if(formId==='specialScorersForm'){await saveSpecialScorers(form);return;}
if(formId==='specialLoucaForm'){await saveSpecialLouca(form);return;}
if(formId==='applyRosterImportForm'){await applyRosterDraft(form);return;}
if(formId==='rosterPreviewForm'){await readRosterPreview(form);return;}
if(formId==='transferWindowForm'){await saveTransferWindow(form);return;}
if(formId==='newOfferForm'){await offer(form);return;}
if(formId==='playerForm'){
const id=form.elements.id.value; const pos=form.elements.position.value.trim()||null;
const shirt=form.elements.shirt.value===''?null:Number(form.elements.shirt.value),overall=form.elements.overall.value===''?null:Number(form.elements.overall.value);
await request(()=>sb.from('players').update({position:pos,shirt_no:shirt,overall:overall}).eq('id',id),'Jogador atualizado.');closeModal();return;}
if(formId==='goalForm'){
const mid=form.elements.match.value,pid=form.elements.player.value,cid=form.elements.club.value,goals=Number(form.elements.goals.value);
const m=data.matches.find(x=>x.id===mid);if(!m)return;
if(![m.home_club_id,m.away_club_id].includes(cid)||!goalPlayersFor(mid,cid).some(p=>p.id===pid))return inform('Selecione um jogador do elenco ativo ou já registrado nesta partida.','error');
 const cap=cid===m.home_club_id?m.home_goals:m.away_goals;
const claimed=data.match_goals.filter(g=>g.match_id===mid&&g.club_id===cid&&g.player_id!==pid).reduce((n,g)=>n+g.goals,0);
if(!Number.isInteger(goals)||goals<1||goals>30||claimed+goals>cap)return inform('A soma dos gols atribuídos não pode superar o placar do clube.','error');
await request(()=>sb.from('match_goals').upsert({match_id:mid,player_id:pid,club_id:cid,goals},{onConflict:'match_id,player_id'}),'Gols do atleta registrados.');closeModal();return;}
if(form.dataset.form==='assignCoach'){
const clubId=form.elements.club.value,coachId=form.elements.coach.value||null;
if(coachId&&(coachEmailStatus[coachId]!==true||data.profiles.find(p=>p.id===coachId)?.access_status!=='approved'))return inform('O técnico precisa confirmar o e-mail e ter acesso aprovado.','error');
await request(()=>sb.from('clubs').update({coach_id:coachId}).eq('id',clubId),'Técnico vinculado ao clube.');return;}
});

async function boot(){if(!configured){renderNotConfigured();return;}
try{const {data:{session},error}=await sb.auth.getSession();if(error)throw error;currentUser=session?.user||null;
if(recoveryMode&&currentUser)renderPasswordReset();else if(currentUser)await loadData();else{renderAuth();if(authCallbackError)inform('Falha na confirmação: '+authCallbackError+'. Peça um novo link de confirmação.','error');}
if(authCallbackError)window.history.replaceState(null,'',window.location.pathname);
sb.auth.onAuthStateChange((event,session)=>{
 if(event==='SIGNED_OUT'){currentUser=null;coachEmailStatus={};accessState='unknown';accessRequests=[];recoveryMode=false;data={profiles:[],clubs:[],players:[],tournaments:[],tournament_entries:[],matches:[],match_goals:[],transfer_offers:[],group_standings:[]};renderAuth();}
 if(event==='PASSWORD_RECOVERY'){recoveryMode=true;currentUser=session?.user||null;renderPasswordReset();return;}
 if(event==='SIGNED_IN'&&session?.user&&!recoveryMode){
  // Consulte o banco fora do callback de autenticação para evitar travamento da biblioteca.
  setTimeout(()=>{if(session.user.id!==currentUser?.id){currentUser=session.user;loadData();}},0);
 }
});
timer=setInterval(()=>{if(currentUser&&document.visibilityState==='visible'&&!$('#modalHost')?.children?.length&&!['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName)){loadData();}},30000);
}catch(e){appRoot().innerHTML=`<main class="setup-page"><h2>Erro ao conectar</h2><p>${htmlEscape(e.message)}</p><p>Verifique site/config.js e a configuração do Supabase.</p></main>`;}}
boot();
