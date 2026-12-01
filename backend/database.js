import {readFileSync} from 'node:fs';
export function migrate(db){
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; BEGIN IMMEDIATE');
  try{
    db.exec(`CREATE TABLE IF NOT EXISTS profiles(id INTEGER PRIMARY KEY,recovery TEXT UNIQUE,state TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY,owner INTEGER REFERENCES profiles(id) ON DELETE CASCADE,expires INTEGER);
      CREATE TABLE IF NOT EXISTS metrics(day TEXT,event TEXT,count INTEGER,PRIMARY KEY(day,event));`);
    const version=db.prepare('PRAGMA user_version').get().user_version;
    if(version>1)throw Error('Database requires a newer application version.');
    if(version===0)db.exec(`
      ALTER TABLE profiles ADD COLUMN public_id TEXT;
      UPDATE profiles SET public_id=lower(hex(randomblob(16)));
      CREATE UNIQUE INDEX profile_public_id ON profiles(public_id);
      CREATE TRIGGER assign_public_id AFTER INSERT ON profiles WHEN NEW.public_id IS NULL BEGIN UPDATE profiles SET public_id=lower(hex(randomblob(16))) WHERE id=NEW.id; END;
      CREATE TABLE identities(subject TEXT PRIMARY KEY,owner INTEGER UNIQUE NOT NULL REFERENCES profiles(id) ON DELETE CASCADE);
      CREATE TABLE challenges(session_key TEXT PRIMARY KEY REFERENCES sessions(key) ON DELETE CASCADE,nonce TEXT NOT NULL,expires INTEGER NOT NULL);
      CREATE TABLE nfl_players(id TEXT PRIMARY KEY,name TEXT NOT NULL,position TEXT NOT NULL,team TEXT,games TEXT NOT NULL);
      CREATE INDEX nfl_names ON nfl_players(name COLLATE NOCASE);
      CREATE TABLE nfl_feed(id INTEGER PRIMARY KEY CHECK(id=1),season INTEGER,source TEXT,as_of TEXT,games TEXT);
      PRAGMA user_version=1;`);
    db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  if(!db.prepare('SELECT id FROM nfl_feed').get()) installFeed(db,JSON.parse(readFileSync(new URL('../data/nfl-2026.json',import.meta.url),'utf8')));
}
export function installFeed(db,feed){
  db.exec('BEGIN IMMEDIATE');
  try{
    const previous=db.prepare('SELECT season,as_of FROM nfl_feed').get();
    if(previous&&(feed.season<previous.season||feed.season===previous.season&&Object.entries(JSON.parse(previous.as_of)).some(([k,v])=>Date.parse(feed.asOf[k])<Date.parse(v))))throw Error('Incoming snapshot is older than the installed feed.');
    db.exec('DELETE FROM nfl_players');
    const insert=db.prepare('INSERT INTO nfl_players VALUES(?,?,?,?,?)');
    for(const p of feed.players)insert.run(p.id,p.name,p.position,p.team,JSON.stringify(p.games));
    db.prepare('INSERT OR REPLACE INTO nfl_feed VALUES(1,?,?,?,?)').run(feed.season,feed.source,JSON.stringify(feed.asOf),JSON.stringify(feed.games));
    db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
}
export function catalog(db,data){
  const feed=db.prepare('SELECT * FROM nfl_feed').get();
  const meta={season:feed.season,source:feed.source,asOf:JSON.parse(feed.as_of)};
  if(data.id){
    const player=db.prepare('SELECT * FROM nfl_players WHERE id=?').get(String(data.id));
    if(!player)throw Error('Player is absent from this snapshot.');
    return {...meta,player:{...player,games:JSON.parse(player.games)},schedule:JSON.parse(feed.games).filter(g=>g.home===player.team||g.away===player.team)};
  }
  const query=String(data.query||'').trim().slice(0,80);
  const players=db.prepare('SELECT id,name,position,team FROM nfl_players WHERE instr(lower(name),lower(?))>0 OR upper(team)=upper(?) ORDER BY json_array_length(games)>0 DESC,name LIMIT 60').all(query,query);
  return {...meta,players};
}
export function contextAnswer(db,question,team){
  const q=question.toLowerCase();
  if(/catch me up|season briefing|latest scores|schedule/.test(q)){
    const feed=db.prepare('SELECT * FROM nfl_feed').get(),games=JSON.parse(feed.games);
    const final=games.filter(g=>g.homeScore!==null&&g.awayScore!==null);
    if(!final.length)return null;
    const week=Math.max(...final.map(g=>g.week));
    return {version:1,kind:'evidence',text:'The latest scores in the '+feed.season+' schedule snapshot are from Week '+week+'. '+final.filter(g=>g.week===week).slice(-4).map(g=>g.away+' '+g.awayScore+' at '+g.home+' '+g.homeScore).join(' · ')+'. Source: '+feed.source+', '+JSON.parse(feed.as_of).schedule+'. Later games may have finished since this update.',chips:['Get me playoff-ready','Analyze my fantasy team']};
  }
  const names=db.prepare('SELECT id,name,position FROM nfl_players WHERE instr(?,lower(name))>0').all(q);
  const chosen=names.length?names:/roster stats|my player stats/.test(q)&&team?team.players.flatMap(p=>db.prepare('SELECT id,name,position FROM nfl_players WHERE lower(name)=lower(?) AND position=?').all(p.name,p.position)):null;
  if(!chosen?.length)return null;
  if(!names.length && team.platform==='Practice')return null;
  const facts=chosen.slice(0,4).map(p=>{
    const {player}=catalog(db,{id:p.id}),g=player.games.at(-1);
    return g?p.name+' (Week '+g.week+' vs '+g.opponent+'): '+g.ppr+' PPR points, '+g.pass+' passing, '+g.rush+' rushing and '+g.receive+' receiving yards.':p.name+' has no recorded regular-season line in this snapshot.';
  });
  const feed=db.prepare('SELECT * FROM nfl_feed').get();
  return {version:1,kind:'evidence',text:facts.join(' ')+' Observed results from '+feed.source+' as of '+JSON.parse(feed.as_of).stats+'. Check current availability before lineup changes.',chips:['Playoff checklist','Analyze my fantasy team']};
}
