import { HISTORICO_2026 as h } from "./historico-2026.js";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const n=v=>Number(v).toLocaleString("pt-BR");
const month=v=>String(v).padStart(2,"0")+"/26";
const table=(heads,rows)=>'<div class="table-overflow"><table><thead><tr>'+heads.map(x=>'<th>'+esc(x)+'</th>').join("")+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+esc(c)+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';
const panel=(title,html)=>'<section class="panel"><header class="panel-head"><h3>'+esc(title)+'</h3></header><div class="panel-body">'+html+'</div></section>';
const pct=v=>Number(v).toFixed(1).replace(".",",")+"%";
const label="Arquivo consolidado 2026 — janeiro a novembro";
const navTabs=[["resumo","Resumo"],["anual","Ranking anual"],["edicoes","Edições"],["artilharia","Artilharia"],["mata","Mata-mata e Louça"],["confrontos","Confrontos diretos"],["notas","Observações"]];
export function historico2026View(tab="resumo"){
 const mode=navTabs.some(x=>x[0]===tab)?tab:"resumo";
 const header='<div class="section-head"><div><h1>Histórico COPOLLGA 2026</h1><p>'+label+' • fonte: Estatísticas Consolidadas • dados preservados do PDF</p></div></div>';
 const tabs='<div class="button-row" style="margin:0 0 18px" role="group" aria-label="Seções do histórico">'+navTabs.map(([id,text])=>'<button type="button" class="button xsmall '+(id===mode?'gold':'')+'" data-action="archive2026Tab" data-tab="'+id+'" aria-pressed="'+(id===mode)+'">'+esc(text)+'</button>').join("")+'</div>';
 let content="";
 if(mode==="resumo"){
  content='<div class="kpi-grid">'+[[h.months.length,"Edições"],[h.totalGames,"Partidas"],[h.totalGoals,"Gols"],[(h.totalGoals/h.totalGames).toFixed(2).replace(".",","),"Gols por jogo"]].map(([v,l])=>'<article class="kpi"><strong>'+esc(v)+'</strong><span>'+esc(l)+'</span></article>').join("")+'</div>';
  content+=panel("Destaques de 2026",'<div class="stack-list">'+h.highlights.map(s=>'<div class="offer-row">'+esc(s)+'</div>').join("")+'</div>');
  content+=panel("Tabela geral por técnico",table(["Técnico","J","V","E","D","GP","GC","SG","Vitórias/J"],h.stats.map(p=>[p.name+(p.guest?" (convidado*)":""),p.games,p.wins,p.draws,p.losses,p.scored,p.conceded,(p.goalDiff>0?"+":"")+p.goalDiff,pct(p.rate)]))+'<p class="muted small">* Marcus disputou somente cinco partidas na edição 09/26. Aproveitamento = vitórias ÷ jogos.</p>');
 }
 if(mode==="anual"){
  content+=panel("Classificação anual — 5/3/2",table(["#","Técnico","Pontos","Títulos","Vices","3º lugares","Pódios","Edições"],h.scores.map((p,i)=>[i+1,p.name+(p.name==="Marcus"?" (conv.)":""),p.points,p.titles,p.runnersUp,p.thirds,p.podiums,p.editions])));
  content+=panel("Evolução da pontuação",table(["Mês","Marlon","Pollga","Pão","Gomes","Edmar","Igor","Talo"],h.pointsEvolution.map(p=>[month(p.month),p.Marlon,p.Pollga,p["Pão"],p.Gomes,p.Edmar,p.Igor,p.Talo])));
  content+='<p class="muted small">Somente colocações em pódio pontuam (+5, +3 e +2). Copa Louça não gera pontos. Não se mistura ao ranking dos novos campeonatos do aplicativo.</p>';
 }
 if(mode==="edicoes"){
  content+=panel("Pódios e números mensais",table(["Edição","Campeão","Vice","3º","Participantes","Jogos","Gols","Gols/jogo"],h.months.map(p=>[month(p.month),p.champion,p.runnerUp,p.third,p.participants,p.games,p.goals,p.avg.toFixed(2).replace(".",",")])));
 }
 if(mode==="artilharia"){
  content+=panel("Artilheiros por edição — registros desde julho",table(["Edição","Artilheiro","Gols","Total de gols identificados","Atletas com gol"],h.topScorerByMonth.map(p=>[month(p.month),p.name,p.goals,p.listedGoals,p.playersWithGoals])));
  content+=panel("Artilharia consolidada de julho a novembro",table(["#","Craque","Gols","Edições com gol"],h.scorers.map((p,i)=>[i+1,p.name,p.goals,p.editionsWithGoal])));
  content+=panel("Conferência da artilharia",table(["Edição","Gols das partidas","Gols atribuídos","Diferença"],h.missingScorerGoals.map(p=>[month(p.month),p.matchGoals,p.listed,p.difference]))+'<p class="muted small">Há 54 gols não atribuídos nas listas de artilheiros. Não foram inventados autores para esses gols.</p>');
 }
 if(mode==="mata"){
  content+=panel("Jogos eliminatórios registrados — julho a novembro",table(["Edição","Fase","Confronto","Placar"],h.knockout.map(p=>[month(p.month),p.stage,p.home+" × "+p.away,p.homeGoals+" × "+p.awayGoals+(p.homePens!==null?" (pên. "+p.homePens+" × "+p.awayPens+")":"")])));
  content+=panel("Desempenho em mata-mata (sem Copa Louça)",table(["Técnico","Jogos","Vitórias","Derrotas","%","Finais","Títulos"],h.mataStats.map(p=>[p.name,p.games,p.wins,p.losses,pct(100*p.wins/p.games),p.finals,p.titles])));
  content+=panel("Copa Louça — o campeão é quem perdeu",table(["Edição","Campeão da Louça","Escapou"],h.louca.map(p=>[month(p.month),p.championOfLouca,p.escaped]))+'<p class="muted small">A Copa Louça não pontua no ranking anual.</p>');
 }
 if(mode==="confrontos"){
  const names=[...new Set(h.h2h.flatMap(p=>[p.playerA,p.playerB]))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
  const rows=h.h2h.map(p=>[p.playerA+" × "+p.playerB,p.games,p.wins+"-"+p.draws+"-"+p.losses,p.goalsFor+"-"+p.goalsAgainst]);
  content+=panel("Todos os confrontos — V-E-D do primeiro técnico",table(["Duelo","J","V-E-D","Gols"],rows));
  content+=panel("Confrontos do convidado Marcus",table(["Duelo","J","V-E-D","Gols"],h.invitedH2h.map(p=>[p.playerA+" × "+p.playerB,p.games,p.wins+"-"+p.draws+"-"+p.losses,p.goalsFor+"-"+p.goalsAgainst])));
  content+='<p class="muted small">Não houve confronto registrado entre Pão × Matheus nem Lobato × Edmar. Dados agregados, sem reconstruir ordem de todas as partidas.</p>';
 }
 if(mode==="notas"){
  content+=panel("Ressalvas e critérios da fonte",'<div class="stack-list">'+h.notes.map(s=>'<div class="offer-row">'+esc(s)+'</div>').join("")+'</div>');
  content+=panel("Origem e separação dos dados",'<p>Fonte: <strong>'+esc(h.source)+'</strong>, abrangendo janeiro a novembro de 2026.</p><p>Estes são registros históricos consolidados e não correspondem aos torneios em andamento no banco Supabase. Os dados não são alterados por novas partidas.</p>');
 }
 return header+tabs+content;
}
