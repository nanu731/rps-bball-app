"""Synthetic public RPC/RLS checks; Auth stand-ins, not signed-user evidence."""
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
import json
import uuid


def run(sql):
    uid = lambda: str(uuid.uuid4())
    owner, coach, manager, player, outsider = [uid() for _ in range(5)]
    team = uid()
    sessions = {a: uid() for a in [owner, coach, manager, player, outsider]}
    for actor, session in sessions.items():
        sql(f"insert into auth.users(id,email,email_confirmed_at) values('{actor}','test-only-{actor}@example.invalid',now());insert into auth.sessions(id,user_id) values('{session}','{actor}');")
    sql(f"insert into public.teams(id,name,owner_auth_uuid) values('{team}','TEST ONLY finished experience','{owner}');")
    for actor in [coach, manager, player]:
        sql(f"insert into public.team_memberships(team_id,user_id,status) values('{team}','{actor}','active');")
    def value(v):
        if v is None: return 'null'
        if isinstance(v, bool): return str(v).lower()
        if isinstance(v, (int, float)): return str(v)
        if isinstance(v, (dict, list)): return "'"+json.dumps(v).replace("'","''")+"'::jsonb"
        return "'"+str(v).replace("'","''")+"'"
    def rpc(actor, name, **args):
        claims = json.dumps({'sub':actor,'session_id':sessions[actor],'exp':4102444800,'role':'authenticated'})
        text = sql("begin;set local role authenticated;set local request.jwt.claims='"+claims+"';select public."+name+'('+','.join(k+'=>'+value(v) for k,v in args.items())+');commit;')
        lines=text.splitlines()
        try: return json.loads(lines[-1]) if lines else None
        except json.JSONDecodeError: return lines[-1]
    def denied(name, fn):
        try: fn()
        except RuntimeError as error:
            assert '42501' in str(error), 'Expected authorization denial, not another SQL failure'
            print('PASS '+name, flush=True)
            return
        raise AssertionError('Expected denial: '+name)
    game_args=dict(p_team_id=team,p_game_id=uid(),p_date='2037-01-01',p_opponent='TEST ONLY opponent',p_home_away='home',p_game_type='regularSeason')
    denied('active player cannot create a game by direct RPC', lambda: rpc(player,'stats_create_game',**game_args))
    def access(actor): return rpc(actor,'team_access',p_team_id=team)
    def preset(actor, role):
        return rpc(owner,'team_apply_staff_preset',p_team_id=team,p_user_id=actor,p_role=role,p_expected_access_revision=access(owner)['access_revision'])
    preset(coach,'coach');preset(manager,'manager');preset(player,'player')
    assert access(coach)['capabilities']==access(manager)['capabilities']
    assert access(coach)['can_propose_stats'] and not access(player)['can_propose_stats']
    print('PASS coach and manager presets have identical plan/stat capabilities, player is read-only',flush=True)
    denied('player cannot grant a staff preset',lambda:rpc(player,'team_apply_staff_preset',p_team_id=team,p_user_id=player,p_role='coach',p_expected_access_revision=access(owner)['access_revision']))
    staff=rpc(owner,'web_session_staff',p_team_id=team)
    assert owner in {entry['id'] for entry in staff} and player not in {entry['id'] for entry in staff}
    assert all(set(entry)=={'id','label','record','clock'} for entry in staff)
    denied('player cannot list assigning staff',lambda:rpc(player,'web_session_staff',p_team_id=team))
    denied('outsider cannot read team work',lambda:rpc(outsider,'web_team_work',p_team_id=team))
    game=rpc(coach,'stats_create_game',**game_args)
    denied('outsider cannot open a team draft',lambda:rpc(outsider,'stats_open_draft',p_team_id=team,p_game_id=game['id'],p_dataset_type='box_scores'))
    denied('player cannot open a draft',lambda:rpc(player,'stats_open_draft',p_team_id=team,p_game_id=game['id'],p_dataset_type='box_scores'))
    roster=rpc(owner,'team_save_roster',p_team_id=team,p_display_name='TEST ONLY player',p_jersey_number='0',p_expected_access_revision=access(owner)['access_revision'])
    game_seat_race(rpc, team, owner, manager, roster)
    chart_box_contract(rpc, access, team, owner, coach, manager, player, outsider, roster)
    spot_hoop_contract(sql, rpc, access, team, owner, coach, manager, player, outsider, roster)
    version=rpc(coach,'stats_open_draft',p_team_id=team,p_game_id=game['id'],p_dataset_type='box_scores')
    records=[dict(gameID=game['id'],playerID=roster,values={'points':0,'assists':None})]
    version=rpc(coach,'stats_save_draft',p_team_id=team,p_version_id=version['id'],p_expected_revision=version['revision'],p_records=records,p_covered_roster=[dict(id=roster,version=1)])
    for name,args in [('stats_save_draft',dict(p_records=records,p_covered_roster=[dict(id=roster,version=1)])),('stats_complete',dict(p_confirm_roster=True)),('stats_submit',{})]:
        denied('player denied '+name,lambda name=name,args=args:rpc(player,name,p_team_id=team,p_version_id=version['id'],p_expected_revision=version['revision'],**args))
    version=rpc(coach,'stats_complete',p_team_id=team,p_version_id=version['id'],p_expected_revision=version['revision'],p_confirm_roster=True)
    version=rpc(coach,'stats_submit',p_team_id=team,p_version_id=version['id'],p_expected_revision=version['revision'])
    assert any(item['target']==game['id'] and item['reason']=='review' for item in rpc(manager,'web_team_work',p_team_id=team))
    assert rpc(player,'web_team_work',p_team_id=team)==[]
    denied('player cannot verify stats',lambda:rpc(player,'stats_review',p_team_id=team,p_version_id=version['id'],p_expected_revision=version['revision'],p_approve=True))
    accepted=rpc(coach,'stats_review',p_team_id=team,p_version_id=version['id'],p_expected_revision=version['revision'],p_approve=True)
    assert accepted['review_actor_user_id']==coach==accepted['author_user_id'] and accepted['records'][0]['values']['points']==0 and accepted['records'][0]['values']['assists'] is None
    print('PASS authorized self-review retains author/verifier and missing versus zero',flush=True)
    denied('player cannot request corrections',lambda:rpc(player,'stats_request_edit',p_team_id=team,p_source_version_id=accepted['id'],p_expected_revision=accepted['revision'],p_reason='TEST ONLY denied'))
    req=rpc(coach,'stats_request_edit',p_team_id=team,p_source_version_id=accepted['id'],p_expected_revision=accepted['revision'],p_reason='TEST ONLY correction')
    correction=rpc(manager,'stats_review_edit',p_team_id=team,p_request_id=req['id'],p_expected_revision=req['revision'],p_approve=True)['version']
    assert correction['base_published_version_id']==accepted['id']
    correction=rpc(coach,'stats_complete',p_team_id=team,p_version_id=correction['id'],p_expected_revision=correction['revision'],p_confirm_roster=True)
    correction=rpc(coach,'stats_publish',p_team_id=team,p_version_id=correction['id'],p_expected_revision=correction['revision'])
    assert correction['review_actor_user_id']==coach
    print('PASS direct author publication also records verifier; correction retains lineage',flush=True)
    rpc(owner,'team_link_player_account',p_team_id=team,p_user_id=player,p_player_id=roster,p_expected_access_revision=access(owner)['access_revision'])
    claims=json.dumps({'sub':player,'session_id':sessions[player],'exp':4102444800,'role':'authenticated'})
    own=sql("begin;set local role authenticated;set local request.jwt.claims='"+claims+"';select player_id from public.team_player_accounts where team_id='"+team+"';commit;")
    assert roster in own
    print('PASS player account link RLS is usable without exposing private actor helper',flush=True)
    denied('player cannot link accounts',lambda:rpc(player,'team_link_player_account',p_team_id=team,p_user_id=manager,p_player_id=roster,p_expected_access_revision=access(owner)['access_revision']))
    season=uid()
    denied('manager cannot change owner season setup',lambda:rpc(manager,'team_save_season',p_team_id=team,p_season_id=season,p_name='TEST ONLY denied',p_expected_access_revision=access(manager)['access_revision']))
    rpc(owner,'team_save_season',p_team_id=team,p_season_id=season,p_name='TEST ONLY explicit season',p_expected_access_revision=access(owner)['access_revision'])
    assert rpc(player,'web_results',p_team_id=team,p_season_id=season)['games']==[]
    rpc(owner,'team_assign_season_game',p_team_id=team,p_season_id=season,p_game_id=game['id'],p_expected_season_id=None,p_expected_access_revision=access(owner)['access_revision'])
    results=rpc(player,'web_results',p_team_id=team,p_season_id=season)
    assert len(results['games'])==1 and len(results['versions'])==1 and results['versions'][0]['id']==correction['id']
    assert results['versions'][0]['records'][0]['values']=={'points':0,'assists':None} and 'author_user_id' not in results['versions'][0]
    denied('outsider cannot read season results',lambda:rpc(outsider,'web_results',p_team_id=team,p_season_id=season))
    # Same UUID belonging to another team cannot be renamed through this team.
    other_team,other_season=uid(),uid()
    sql(f"insert into public.teams(id,name,owner_auth_uuid) values('{other_team}','TEST ONLY other season team','{owner}');")
    rpc(owner,'team_save_season',p_team_id=other_team,p_season_id=other_season,p_name='TEST ONLY retained other season',p_expected_access_revision=rpc(owner,'team_access',p_team_id=other_team)['access_revision'])
    denied('cross-team season UUID cannot be overwritten',lambda:rpc(owner,'team_save_season',p_team_id=team,p_season_id=other_season,p_name='TEST ONLY denied overwrite',p_expected_access_revision=access(owner)['access_revision']))
    print('PASS explicit season results use current accepted pointers once and preserve missing values',flush=True)
    practice=uid()
    document={'schema':1,'session':{'id':practice,'kind':'practice','title':'TEST ONLY independently shared plan','date':'2037-01-01','venue':'home','season':'regularSeason','players':[],'spots':['TEST ONLY spot '+str(n) for n in range(1,10)],'protocol':'TEST ONLY protocol','plan':[{'id':uid(),'name':'TEST ONLY drill','minutes':'','instructions':'TEST ONLY instructions'}],'shooting':{},'ft':{},'observations':[],'changes':[],'savedAt':'2037-01-01T00:00:00.000Z'}}
    def command(actor,action,revision,doc=None,arg=None):
        return rpc(actor,'web_session_command',p_team_id=team,p_operation_id=uid(),p_action=action,p_session_id=practice,p_expected_revision=revision,p_expected_access_revision=access(actor)['access_revision'],p_document=doc,p_argument=arg or {})
    state=command(manager,'create',0,document)
    op=uid();args=dict(p_team_id=team,p_practice_id=practice,p_operation_id=op,p_expected_revision=state['session']['revision'])
    denied('player cannot share a builder plan',lambda:rpc(player,'web_plan_share',**args))
    shared=rpc(manager,'web_plan_share',**args)
    assert rpc(manager,'web_plan_share',**args)==shared
    listing=rpc(player,'web_plan_list',p_team_id=team,p_practice_id=practice)
    assert len(listing)==1 and listing[0]['is_current'] and listing[0]['operation_id'] is None
    assert set(listing[0]['builder'])=={'title','date','plan','protocol','spots'}
    assert state['session']['accepted_snapshot_id'] is None
    assert rpc(manager,'web_plan_list',p_team_id=team,p_practice_id=practice)[0]['operation_id']==op
    denied('outsider cannot read early shared plan',lambda:rpc(outsider,'web_plan_list',p_team_id=team,p_practice_id=practice))
    denied('player cannot reserve practice PDF bytes',lambda:rpc(player,'file_reserve',p_team_id=team,p_resource_id=uid(),p_kind='practice_plan',p_target_id=practice,p_operation_id=uid(),p_declared_bytes=100,p_title='TEST ONLY denied PDF'))
    document['session']['plan'][0]['instructions']='TEST ONLY revised instructions'
    state=command(manager,'save',state['session']['revision'],document,{'assignment_revision':state['session']['assignment_revision']})
    rpc(manager,'web_plan_share',p_team_id=team,p_practice_id=practice,p_operation_id=uid(),p_expected_revision=state['session']['revision'])
    listing=rpc(player,'web_plan_list',p_team_id=team,p_practice_id=practice)
    assert len(listing)==2 and listing[0]['is_current'] and not listing[1]['is_current'] and listing[1]['builder']['plan'][0]['instructions']=='TEST ONLY instructions'
    print('PASS builder sharing is idempotent, versioned, team-only and independent of statistical publication',flush=True)
    rpc(owner,'team_set_capability',p_team_id=team,p_user_id=manager,p_capability='members.manage',p_enabled=True,p_expected_access_revision=access(owner)['access_revision'])
    denied('player preset rejects remaining administration authority',lambda:preset(manager,'player'))
    rpc(owner,'team_set_capability',p_team_id=team,p_user_id=manager,p_capability='members.manage',p_enabled=False,p_expected_access_revision=access(owner)['access_revision'])
    preset(manager,'player')
    assert not access(manager)['can_propose_stats']
    denied('demoted manager cannot write a new game',lambda:rpc(manager,'stats_create_game',**dict(game_args,p_game_id=uid())))
    player_id=uid()
    def save_roster(actor, **changes):
        args=dict(p_team_id=team,p_roster_id=player_id,p_expected_version=None,
                  p_expected_access_revision=access(actor)['access_revision'],
                  p_first_name='Test',p_last_name='Player',p_jersey_number='00',p_photo=None)
        return rpc(actor,'web_save_roster_player',**dict(args,**changes))
    def roster_for(actor):
        return rpc(actor,'web_roster',p_team_id=team)
    def rejected(code, fn):
        try: fn()
        except RuntimeError as error:
            assert code in str(error)
        else: raise AssertionError('Expected '+code)
    assert roster_for(owner)['can_edit'] and roster_for(coach)['can_edit']
    assert not roster_for(player)['can_edit'] and not roster_for(manager)['can_edit']
    denied('outsider cannot see roster',lambda:roster_for(outsider))
    denied('anonymous role cannot invoke the roster',lambda:sql(f"begin;set local role anon;select public.web_roster('{team}');commit;"))
    denied('authenticated role cannot read the private photo table',lambda:sql("begin;set local role authenticated;select * from team_private.web_roster_profiles;commit;"))
    denied('player cannot add roster entry',lambda:save_roster(player))
    preset(manager,'manager')
    rpc(owner,'team_set_capability',p_team_id=team,p_user_id=manager,p_capability='roster.manage',p_enabled=True,p_expected_access_revision=access(owner)['access_revision'])
    denied('manager cannot add roster entries through a legacy grant',lambda:save_roster(manager))
    denied('manager cannot use legacy roster RPC',lambda:rpc(manager,'team_save_roster',p_team_id=team,p_display_name='Test Denied',p_jersey_number='00',p_expected_access_revision=access(manager)['access_revision']))
    rejected('22023',lambda:save_roster(coach,p_first_name=' '))
    rejected('22023',lambda:save_roster(coach,p_jersey_number='XX'))
    rejected('22023',lambda:save_roster(coach,p_photo='AAAAAA=='))
    assert save_roster(coach)==player_id
    rejected('PT409',lambda:save_roster(coach))
    entry=next(p for p in roster_for(player)['players'] if p['id']==player_id)
    assert entry['number']=='00' and entry['last_name']=='Player' and entry['photo'] is None
    # Seed a historical image directly. A normal edit must preserve it privately.
    photo='/9j/4P/Z'
    where=f"team_id='{team}' and roster_id='{player_id}'"
    sql(f"update team_private.web_roster_profiles set photo_jpeg=decode('{photo}','base64') where {where};")
    for actor in (owner, coach, manager, player):
        assert next(p for p in roster_for(actor)['players'] if p['id']==player_id)['photo'] is None
    rejected('22023',lambda:save_roster(owner,p_expected_version=1,p_first_name='Updated',p_photo=photo))
    assert save_roster(owner,p_expected_version=1,p_first_name='Updated')==player_id
    entry=next(p for p in roster_for(manager)['players'] if p['id']==player_id)
    assert entry['photo'] is None and entry['version']==2 and entry['first_name']=='Updated'
    assert sql(f"select encode(photo_jpeg,'base64') from team_private.web_roster_profiles where {where};")==photo
    assert sql(f"select display_name from public.roster_entry_revisions where roster_id='{player_id}' and version=1;")=='Test Player'
    rejected('PT409',lambda:save_roster(coach,p_expected_version=1))
    preset(coach,'manager')
    assert not roster_for(coach)['can_edit']
    denied('coach demotion ends roster editing',lambda:save_roster(coach,p_expected_version=2))
    assert save_roster(owner,p_expected_version=2)==player_id
    assert next(p for p in roster_for(player)['players'] if p['id']==player_id)['photo'] is None
    print('PASS roster names, disabled photo reads and writes, role fences, and preserved player revisions',flush=True)
    sql(f"update public.team_memberships set status='removed' where team_id='{team}' and user_id='{coach}';")
    denied('removed staff member denied current access',lambda:access(coach))
    denied('removed staff member cannot read roster',lambda:roster_for(coach))

def game_seat_race(rpc, team, owner, manager, roster):
    from threading import Barrier
    game = str(uuid.uuid4())
    rpc(owner, 'web_create_rostered_game', p_team_id=team, p_game_id=game,
        p_date='2037-01-01', p_opponent='TEST ONLY competing claims', p_home_away='home',
        p_game_type='regularSeason', p_player_ids='{'+roster+'}')
    start = Barrier(2)
    def compete(actor):
        start.wait(timeout=10)
        try:
            rpc(actor, 'web_assign_game_seat', p_team_id=team, p_game_id=game, p_seat='box',
                p_user_id=actor, p_expected_revision=0)
            return actor
        except RuntimeError as error:
            assert str(error) in ('SQLSTATE 42501', 'SQLSTATE PT409')
    with ThreadPoolExecutor(max_workers=2) as pool:
        winners = [actor for actor in pool.map(compete, [manager, owner]) if actor]
    state = rpc(owner, 'web_game_seats', p_team_id=team, p_game_id=game)
    assert winners == [state['box']['user_id']] and state['box']['revision'] == 1 and state['chart']['user_id'] is None
    print('PASS exactly one simultaneous manager claim commits', flush=True)


def chart_box_contract(rpc, access, team, owner, coach, manager, viewer, outsider, roster):
    def uid(): return str(uuid.uuid4())
    game=uid()
    rpc(owner, 'stats_create_game', p_team_id=team, p_game_id=game, p_date='2037-01-01',
        p_opponent='TEST ONLY chart box', p_home_away='home', p_game_type='regularSeason')
    at='2037-01-01T00:00:00.000Z'

    def command(actor, action, session, revision, document=None, argument=None):
        return rpc(actor, 'web_session_command', p_team_id=team, p_operation_id=uid(),
            p_action=action, p_session_id=session, p_expected_revision=revision,
            p_expected_access_revision=access(actor)['access_revision'], p_document=document,
            p_argument=argument or {})

    def document(session):
        return {'schema': 1, 'session': {'id': session, 'kind': 'game',
            'title': 'TEST ONLY recording', 'date':'2037-01-01','venue':'home','season':'regularSeason',
            'players':[{'id':roster,'name':'TEST ONLY player','number':'0','version':1}],
            'spots':list('abcdefghi'),'protocol':'','plan':[], 'shooting':{},'ft':{},
            'observations':[],'changes':[],'savedAt':at}}

    def results(actor=viewer):
        return rpc(actor, 'web_results', p_team_id=team, p_game_id=game)

    def denied(code, action):
        try: action()
        except RuntimeError as error:
            assert str(error) == 'SQLSTATE '+code
        else:
            raise AssertionError('Unexpected chart operation success')

    older, active=uid(),uid()
    old=document(older)
    linked=document(active)
    linked['session']['courtBox']=True
    command(coach,'create',older,0,old,{'game_id':game})
    command(coach,'create',active,0,linked,{'game_id':game})
    assigned=rpc(coach,'web_team_work',p_team_id=team)
    assert {item['session'] for item in assigned if item['target']==game and item['reason']=='assigned'}=={older,active}
    assert not any(item['target']==game for item in rpc(viewer,'web_team_work',p_team_id=team))
    earlier_game, earlier_chart = uid(), uid()
    rpc(owner, 'stats_create_game', p_team_id=team, p_game_id=earlier_game, p_date='2000-01-01',
        p_opponent='TEST ONLY past assignment', p_home_away='home', p_game_type='regularSeason')
    earlier_doc = document(earlier_chart)
    earlier_doc['session']['date'] = '2000-01-01'
    command(coach, 'create', earlier_chart, 0, earlier_doc, {'game_id':earlier_game})
    assert not any(item['target']==earlier_game for item in rpc(coach,'web_team_work',p_team_id=team))
    assert rpc(coach,'web_session_state',p_team_id=team,p_session_id=earlier_chart)['session']['id']==earlier_chart
    assert results()['charts']==[] and results(coach)['charts']==[]
    denied('42501', lambda: results(outsider))
    duplicate=document(uid())
    duplicate['session']['courtBox']=True
    denied('PT409', lambda: command(manager,'create',duplicate['session']['id'],0,duplicate,{'game_id':game}))
    old['session']['courtBox']=True
    denied('PT409', lambda: command(coach,'save',older,1,old,{'assignment_revision':1}))
    stopped=deepcopy(linked)
    del stopped['session']['courtBox']
    denied('PT409', lambda: command(coach,'save',active,1,stopped,{'assignment_revision':1}))

    def attempt(kind, points, made):
        xy=.5 if kind=='shot' else None
        return {'id':uid(),'kind':kind,'team':'ours','playerID':roster, 'x':xy,'y':xy,
                'value':points,'made':made,'label':'','note':'','at':at,'period':'Period 1','clock':0}

    def change(retained, before, after):
        return {'id':uid(),'eventID':retained['id'],'before':before,'after':after,'at':at}

    two, free, removed=attempt('shot',2,True),attempt('freeThrow',1,True),attempt('shot',3,True)
    corrected=two | {'made':False}
    linked['session']['changes']=[
        change(two,None,two), change(free,None,free), change(removed,None,removed),
        change(two,two,corrected),
    ]
    last=linked['session']['changes'][2]
    linked['session']['changes'].append(change(removed,removed,None) | {'undoOf':last['id']})
    draft=command(coach,'save',active,1,linked,{'assignment_revision':1})
    assert results()['charts']==[]
    submitted=command(coach,'submit',active,draft['session']['revision'])
    published=command(manager,'review',active,submitted['session']['revision'],argument={'approve':True})
    before=results()
    assert before['versions']==[]
    assert len(before['charts'])==1 and before['charts'][0]['box_shooting'] is True
    chart=before['charts'][0]
    assert chart['snapshot_id']==published['session']['accepted_snapshot_id']
    assert {e['id']:e for e in chart['events']}=={corrected['id']:corrected,free['id']:free}
    assert chart['players']==linked['session']['players']

    submitted_old=command(coach,'submit',older,1)
    command(manager,'review',older,submitted_old['session']['revision'],argument={'approve':True})
    assert {c['id']:c['box_shooting'] for c in results()['charts']}=={active:True,older:False}
    requested=command(coach,'request_edit',active,published['session']['revision'])
    reopened=command(manager,'reopen',active,requested['session']['revision'])
    linked['session']['changes'].append(change(two,corrected,two))
    command(coach,'save',active,reopened['session']['revision'],linked,{'assignment_revision':2})
    assert next(c for c in results()['charts'] if c['id']==active)==chart

    version=rpc(coach,'stats_open_draft',p_team_id=team,p_game_id=game,p_dataset_type='box_scores')
    records=[{'gameID':game,'playerID':roster,'values':{'assists':2}}]
    saved=rpc(coach,'stats_save_draft',p_team_id=team,p_version_id=version['id'],
        p_expected_revision=version['revision'],p_records=records,p_covered_roster=[{'id':roster,'version':1}])
    assert results()['versions']==[]
    complete=rpc(coach,'stats_complete',p_team_id=team,p_version_id=version['id'],
        p_expected_revision=saved['revision'],p_confirm_roster=True)
    accepted=rpc(coach,'stats_publish',p_team_id=team,p_version_id=version['id'],
        p_expected_revision=complete['revision'])
    result=results()
    assert result['versions'][0]['id']==accepted['id'] and result['versions'][0]['records']==records
    assert next(c for c in result['charts'] if c['id']==active)==chart
    print('PASS explicit chart source, accepted-only effective shots, retained independent official publication',flush=True)
    current=rpc(coach,'web_session_state',p_team_id=team,p_session_id=active)['session']
    team_save=command(coach,'save_shared',active,current['revision'],linked,{'assignment_revision':current['assignment_revision']})
    chart=next(c for c in results()['charts'] if c['id']==active)
    assert chart['snapshot_id']==team_save['session']['current_snapshot_id'] and len(chart['events'])==2
    assert next(e for e in chart['events'] if e['id']==two['id'])['made'] is True
    assert results()['versions'][0]['id']==accepted['id']
    print('PASS team save immediately updates the player chart without duplicating the official box score',flush=True)



def spot_hoop_contract(sql, rpc, access, team, owner, coach, manager, viewer, outsider, roster):
    def uid():
        return str(uuid.uuid4())

    practice = uid()
    second = rpc(owner, 'team_save_roster', p_team_id=team, p_display_name='TEST ONLY hoop player 2',
                 p_jersey_number='1', p_expected_access_revision=access(owner)['access_revision'])
    at = '2037-01-01T00:00:00.000Z'
    doc = {'schema': 1, 'session': {
        'id': practice, 'kind': 'practice', 'title': 'TEST ONLY shared hoops', 'date': '2037-01-01',
        'venue': 'home', 'season': 'regularSeason', 'protocol': '',
        'players': [{'id': roster, 'name': 'TEST ONLY player', 'number': '0', 'version': 1},
                    {'id': second, 'name': 'TEST ONLY hoop player 2', 'number': '1', 'version': 1}],
        'spots': ['Spot '+str(i) for i in range(1, 10)], 'plan': [], 'shooting': {}, 'ft': {},
        'observations': [], 'changes': [], 'savedAt': at}}

    def command(actor, action, revision, document=None, arg=None, session=None):
        return rpc(actor, 'web_session_command', p_team_id=team, p_operation_id=uid(),
                   p_action=action, p_session_id=session or practice, p_expected_revision=revision,
                   p_expected_access_revision=access(actor)['access_revision'],
                   p_document=document, p_argument=arg or {})

    def observation(kind, hoop, player_id=None, values=None, suffix='', **extra):
        names = {1: ('group', 'note', 'A shooter assigned to a hoop for spot shooting.'),
                 2: ('rotation', 'count', 'Rotations 1 to 4; 5 means the group finished.'),
                 3: ('attempt', 'makes', 'One observed shot, identified by hoop, rotation and named spot.'),
                 4: ('turn', 'count', "Position in the hoop's shooting order.")}
        name, field, definition = names[kind]
        long_rotation = kind == 2 and hoop.endswith(' / 25')
        fixed_rotation = kind == 2 and hoop.removesuffix(' / Left').endswith(' / 25v2')
        if fixed_rotation:
            definition = 'Rotations 1 to 8; 9 means the group finished.'
        elif long_rotation:
            definition = 'Rotations 1 to 7; 8 means the group finished.'
        return dict(id=uid(), playerID=player_id, at=at, note=hoop+suffix, values=values or {},
                    template=dict(id='92b0e320-f0e6-44c9-bd56-f9b5e27daa0'+str(kind),
                                  name='Spot shooting '+name, kind=field, definition=definition, version=3 if fixed_rotation else 2 if long_rotation else 1),
                    **extra)

    def attempt(hoop, shooter, made='0', suffix=' · 1 · Right elbow', **extra):
        return observation(3, hoop, shooter, {'made': made, 'attempts': '1'}, suffix, **extra)

    def save(actor, hoop, expected, observations, operation=None, session=None):
        return rpc(actor, 'web_save_spot_hoop', p_team_id=team, p_session_id=session or practice, p_hoop=hoop,
                   p_expected_count=expected, p_observations=observations, p_command_id=operation or uid())

    def state(actor):
        return rpc(actor, 'web_session_state', p_team_id=team, p_session_id=practice)

    def take_over(actor, hoop, revision):
        return rpc(actor, 'web_take_over_spot_hoop', p_team_id=team, p_session_id=practice, p_hoop=hoop,
                   p_expected_revision=revision)

    def records(result):
        return result['document']['session']['observations']

    def denied(label, code, attempt_call):
        before = state(owner)
        try:
            attempt_call()
        except RuntimeError as error:
            assert str(error) == 'SQLSTATE '+code, label
        else:
            raise AssertionError('Unexpected success: '+label)
        after = state(owner)
        assert before['document'] == after['document'] and before['session'] == after['session'], label

    command(coach, 'create', 0, doc)
    first, other = 'Hoop 1', 'Hoop 99'
    op = uid()
    first_shot, other_shot = attempt(first, roster), attempt(other, second, '1')
    one = [observation(1, first, roster), observation(2, first, values={'count':'1'}),
           observation(4, first, values={'count':'0'}), first_shot]
    two = [observation(1, other, second), observation(2, other, values={'count':'1'}), other_shot]
    with ThreadPoolExecutor(max_workers=2) as writers:
        a = writers.submit(save, coach, first, 0, one, op)
        b = writers.submit(save, manager, other, 0, two)
        first_reply, second_reply = a.result(), b.result()
    current = state(coach)
    assert current['session']['revision'] == 3
    assert {o['id'] for o in records(current)} == {o['id'] for o in one+two}
    assert first_reply['count'] == 4 and second_reply['count'] == 3
    assert save(coach, first, 0, one, op) == first_reply
    assert rpc(coach, 'web_session_receipt', p_team_id=team, p_operation_id=op) == first_reply
    denied('operation payload replay', 'PT409', lambda: save(coach, first, 0, one+[attempt(first, roster)], op))
    denied('stale count at same hoop', 'PT409', lambda: save(coach, first, 0, [attempt(first, roster)]))
    denied('other staff cannot take a claimed hoop', '42501', lambda: save(manager, first, 4, [attempt(first, roster)]))
    denied('viewer cannot claim free hoop', '42501', lambda: save(viewer, 'Hoop 3', 0, one))
    denied('outsider cannot save', '42501', lambda: save(outsider, first, 4, [attempt(first, roster)]))
    assert state(viewer)['document'] is None and 'spot_hoops' not in state(viewer)
    assert current['spot_hoops'] == {first:True, other:False}
    denied('same-run player cannot join a second hoop', 'PT409',
           lambda: save(manager, 'Hoop 3', 0, [observation(1, 'Hoop 3', roster)]))
    denied('in-progress hoop blocks submission', 'PT409', lambda: command(coach, 'submit', 3))
    print('PASS concurrent hoop saves merge, commands replay exactly, stale/foreign writers are denied', flush=True)

    denied('noncanonical hoop number', '22023',
           lambda: save(coach, 'Hoop 01', 0, [observation(1, 'Hoop 01', roster)]))
    denied('wrong hoop within batch', '22023', lambda: save(coach, first, 4, [attempt(first, roster), other_shot | {'id':uid()}]))
    denied('wrong group member', '22023', lambda: save(coach, first, 4, [attempt(first, second)]))
    denied('wrong rotation spot', '22023', lambda: save(coach, first, 4, [attempt(first, roster, suffix=' · 1 · Top of the key')]))
    altered = attempt(first, roster)
    altered['template']['definition'] = 'TEST ONLY unauthorized definition'
    denied('built-in identity cannot redefine the drill', '22023', lambda: save(coach, first, 4, [altered]))
    denied('invalid outcome', '22023', lambda: save(coach, first, 4, [attempt(first, roster, made='2')]))
    denied('cross-hoop correction', '22023', lambda: save(coach, first, 4, [attempt(first, roster, supersedes=other_shot['id'])]))
    current_doc = current['document']
    bypass = deepcopy(current_doc)
    bypass['session']['observations'].append(attempt(first, roster))
    denied('whole-document save cannot append protected records', '42501',
           lambda: command(coach, 'save', 3, bypass, {'assignment_revision':1}))
    bypass['session']['observations'][-1] = observation(1, first, roster, supersedes=first_shot['id'])
    bypass['session']['observations'][-1]['template']['id'] = uid()
    denied('whole-document save cannot hide protected correction under another template', '42501',
           lambda: command(coach, 'save', 3, bypass, {'assignment_revision':1}))
    forged = deepcopy(doc)
    forged['session']['id'] = uid()
    forged['session']['observations'] = one
    denied('whole-document creation cannot bypass hoop ownership', '42501',
           lambda: command(coach, 'create', 0, forged, session=forged['session']['id']))
    print('PASS fixed shot validation and legacy entry bypass protection', flush=True)

    denied('viewer cannot take over', '42501', lambda: take_over(viewer, other, 3))
    denied('stale revision cannot take over', 'PT409', lambda: take_over(owner, other, 2))
    denied('unclaimed hoop is started via save', 'PT409', lambda: take_over(owner, 'Hoop 3', 3))
    takeover = take_over(owner, other, 3)
    assert takeover == {'session_id':practice, 'hoop':other, 'recorder_user_id':owner, 'revision':4}
    assert state(owner)['spot_hoops'][other] and not state(manager)['spot_hoops'][other]
    assert records(state(owner)) == records(current)
    assert take_over(owner, other, 4) == takeover
    assert sql(f"""select count(*) from public.team_audit_events where team_id='{team}' and
        target_id='{practice}' and actor_user_id='{owner}' and action='web_session.spot_hoop_takeover'""") == '1'
    denied('takeover fences former recorder', '42501',
           lambda: save(manager, other, 3, [attempt(other, second)]))
    print('PASS explicit takeover preserves records, fences old writer, and retains actor audit', flush=True)

    repeat = 'Hoop 1 / Run 2'
    again = [observation(1, repeat, roster), observation(1, repeat, second), observation(2, repeat, values={'count':'1'}),
             attempt(repeat, roster)]
    assert save(manager, repeat, 0, again)['count'] == 4
    denied('cannot drop the next shooter to finish a rotation early', '22023', lambda: save(manager, repeat, 4, [
        observation(4, repeat, values={'count':'1'}),
        again[1] | {'id':uid(),'supersedes':again[1]['id'],'withdrawn':True,'correctedAt':at},
        observation(2, repeat, values={'count':'2'},supersedes=again[2]['id'])]))
    denied('cannot skip to finished', '22023', lambda: save(coach, first, 4, [
        observation(2, first, values={'count':'5'}, supersedes=one[1]['id'])]))

    denied('turns must finish before the next rotation', '22023', lambda: save(coach, first, 4, [
        observation(2, first, values={'count':'2'}, supersedes=one[1]['id'])]))

    def finish(actor, hoop, initial):
        prior = next(o['id'] for o in initial if o['template']['name']=='Spot shooting rotation')
        group_size = sum(o['template']['name']=='Spot shooting group' for o in initial)
        turn_id = next((o['id'] for o in initial if o['template']['name']=='Spot shooting turn'),None)
        appended = []
        for rotation in range(2, 6):
            for index in range(1,group_size+1):
                advanced = observation(4, hoop, values={'count':str(index)}, **({'supersedes':turn_id} if turn_id else {}))
                appended.append(advanced)
                turn_id = advanced['id']
            row = observation(2, hoop, values={'count':str(rotation)}, supersedes=prior)
            reset = observation(4, hoop, values={'count':'0'}, supersedes=advanced['id'])
            appended.extend([row,reset])
            prior, turn_id = row['id'], reset['id']
        return save(actor, hoop, len(initial), appended)

    first_count = finish(coach, first, one)['count']
    finish(owner, other, two)
    denied('only an unfinished repeat still blocks submit', 'PT409',
           lambda: command(coach, 'submit', state(owner)['session']['revision']))
    full = finish(manager, repeat, again)
    shared = command(coach, 'submit', full['session']['revision'])
    accepted_count = len(records(full))
    assert len(records(shared)) == accepted_count and shared['session']['status'] == 'submitted'
    denied('submission freezes hoop saves', 'PT409',
           lambda: save(coach, first, first_count, [attempt(first, roster)]))
    accepted = command(manager, 'review', shared['session']['revision'], arg={'approve': True})
    pointer = accepted['session']['accepted_snapshot_id']
    assert len(records(state(viewer))) == accepted_count
    requested = command(coach, 'request_edit', accepted['session']['revision'])
    reopened = command(manager, 'reopen', requested['session']['revision'])
    assert reopened['session']['base_accepted_snapshot_id'] == pointer
    correction = attempt(first, roster, made='1', suffix=' · 1 · Right short corner · estimated',
                         supersedes=first_shot['id'], correctedAt=at)
    draft = save(coach, first, first_count, [correction])
    assert correction in records(draft) and first_shot in records(draft)
    assert state(viewer)['document_snapshot_id'] == pointer and correction not in records(state(viewer))
    denied('cannot fork an earlier correction', '22023',
           lambda: save(coach, first, first_count+1, [attempt(first, roster, supersedes=first_shot['id'])]))
    print('PASS distinct runs and completed hoops gate review; corrections retain accepted history', flush=True)

    def record_permission(enabled):
        rpc(owner, 'team_set_capability', p_team_id=team, p_user_id=coach, p_capability='sessions.record',
            p_enabled=enabled, p_expected_access_revision=access(owner)['access_revision'])

    record_permission(False)
    denied('revoked recorder cannot save', '42501', lambda: save(coach, first, first_count+1, [attempt(first, roster)]))
    denied('revoked recorder cannot take over', '42501',
           lambda: take_over(coach, other, state(owner)['session']['revision']))
    denied('revoked recorder cannot replay', '42501', lambda: save(coach, first, 0, one, op))
    denied('revoked recorder cannot fetch receipt', '42501',
           lambda: rpc(coach, 'web_session_receipt', p_team_id=team, p_operation_id=op))
    record_permission(True)
    assert sql("""select relrowsecurity and not has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE')
                   from pg_class where oid='team_private.web_spot_hoop_recorders'::regclass""") == 't'
    assert sql("""select not has_function_privilege('anon',
        'public.web_save_spot_hoop(uuid,uuid,text,integer,jsonb,uuid)','EXECUTE')""") == 't'
    print('PASS current grants gate saves and receipts; recorder table and anonymous RPC access are closed', flush=True)
    legacy_practice = practice
    legacy_snapshot = state(owner)
    practice = uid()
    short_id, long_id, repeat_id = uid(), uid(), uid()

    def plan_row(row, minutes):
        name = str(minutes) + ' minute shooting'
        return dict(id=row, name=name, minutes=str(minutes), instructions='TEST ONLY protocol',
                    template=dict(id='92b0e320-f0e6-44c9-bd56-f9b5e27daa0'+('7' if minutes==25 else '6'),
                                  name=name, kind='note', definition='TEST ONLY protocol',
                                  version=1 if minutes==25 else 2))

    plan = deepcopy(doc)
    plan['session'].update(id=practice, title='TEST ONLY planned shooting',
                           plan=[plan_row(short_id, 12), plan_row(long_id, 25), plan_row(repeat_id, 25)])
    plan['session']['plan'][-1]['template']['version'] = 2
    command(coach, 'create', 0, plan)

    def start_group(hoop, player_id):
        return [observation(1, hoop, player_id), observation(2, hoop, values={'count':'1'}),
                observation(4, hoop, values={'count':'0'})]

    midrange = [('Right elbow', 'Right short corner'), ('Right elbow','Left elbow'), ('Left elbow','Left short corner')]
    long_rotations = midrange + [('Right corner three','Right elbow three'), ('Right elbow three','Top of key three'),
                                 ('Top of key three','Left elbow three'), ('Left elbow three','Left corner three')]
    short_rotations = midrange + [('Top of the key',)]
    long_hoop = f'Hoop 1 / Drill {long_id} / 25'
    partner = f'Hoop 2 / Drill {long_id} / 25'
    short_hoop = f'Hoop 1 / Drill {short_id} / 12'
    repeat_hoop = f'Hoop 1 / Drill {repeat_id} / 25v2'
    wrong_hoop = f'Hoop 1 / Drill {short_id} / 25'
    denied('wrong format for saved drill row', '22023', lambda: save(coach, wrong_hoop, 0, start_group(wrong_hoop, roster)))
    missing = f'Hoop 3 / Drill {uid()} / 25'
    denied('unknown occurrence', '22023', lambda: save(coach, missing, 0, start_group(missing, roster)))
    op = uid()
    first = start_group(long_hoop, roster)
    paired = start_group(partner, second)
    with ThreadPoolExecutor(max_workers=2) as writers:
        a = writers.submit(save, coach, long_hoop, 0, first, op)
        b = writers.submit(save, manager, partner, 0, paired)
        original, _ = a.result(), b.result()
    assert save(coach, long_hoop, 0, first, op) == original
    assert state(coach)['spot_hoops'] == {long_hoop: True, partner: False}
    denied('different recorder cannot open same planned hoop again', '42501',
           lambda: save(manager, long_hoop, 0, start_group(long_hoop, second)))
    duplicate = f'Hoop 3 / Drill {long_id} / 25'
    denied('player limited to one hoop per occurrence', 'PT409',
           lambda: save(manager, duplicate, 0, start_group(duplicate, roster)))
    denied('long rotation does not accept a short-only location', '22023',
           lambda: save(coach, long_hoop, len(first), [attempt(long_hoop, roster, suffix=' · 4 · Top of the key')]))
    assert state(viewer)['document'] is None

    short = start_group(short_hoop, roster)
    repeated = start_group(repeat_hoop, roster)
    assert save(coach, short_hoop, 0, short)['count'] == 3
    assert save(manager, repeat_hoop, 0, repeated)['count'] == 3

    def capture_rounds(actor, hoop, shooter, history, rotations, start=1, end=None):
        phase_id, turn_id = history[-2]['id'], history[-1]['id']
        added = []
        for number in range(start, (end or len(rotations)) + 1):
            for index, spot in enumerate(rotations[number-1]):
                added.append(attempt(hoop, shooter, str(index % 2), suffix=f' · {number} · {spot}'))
            turn = observation(4, hoop, values={'count':'1'}, supersedes=turn_id)
            advanced = observation(2, hoop, values={'count':str(number+1)}, supersedes=phase_id)
            reset = observation(4, hoop, values={'count':'0'}, supersedes=turn['id'])
            added.extend([turn, advanced, reset])
            phase_id, turn_id = advanced['id'], reset['id']
        save(actor, hoop, len(history), added)
        return history + added

    capture_rounds(manager, partner, second, paired, long_rotations)
    capture_rounds(coach, short_hoop, roster, short, short_rotations)
    fixed_rotations = midrange + [(spot,) for spot in ('Left corner three', 'Left wing three', 'Top of key three', 'Right wing three', 'Right corner three')]
    denied('old key cannot start a second station for a fixed-location plan', '22023',
           lambda: save(manager, repeat_hoop[:-2], 0, start_group(repeat_hoop[:-2], roster)))
    denied('old perimeter location rejected for new rotations', '22023',
           lambda: save(manager, repeat_hoop, len(repeated), [attempt(repeat_hoop, roster, suffix=' · 4 · Right corner three')]))
    capture_rounds(manager, repeat_hoop, roster, repeated, fixed_rotations)
    left_short = short_hoop.replace('Hoop 1', 'Hoop 2') + ' / Left'
    left_fixed = repeat_hoop.replace('Hoop 1', 'Hoop 2') + ' / Left'
    left_midrange = [('Left elbow', 'Left short corner'), ('Left elbow', 'Right elbow'), ('Right elbow', 'Right short corner')]
    left_short_rounds = left_midrange + [('Top of the key',)]
    left_fixed_rounds = left_midrange + [(spot,) for spot in ('Right corner three', 'Right wing three', 'Top of key three', 'Left wing three', 'Left corner three')]
    for key in (long_hoop + ' / Left', 'Hoop 3 / Left', 'Hoop 3 / Run 2 / Left', short_hoop + ' / Right'):
        denied('unsupported side key', '22023', lambda: save(coach, key, 0, start_group(key, second)))
    for key, rotations in [(left_short, left_short_rounds), (left_fixed, left_fixed_rounds)]:
        initial = start_group(key, second)
        denied('player at another physical hoop in this occurrence', 'PT409',
               lambda: save(manager, key, 0, start_group(key, roster)))
        save(manager, key, 0, initial)
        opposite = key.removesuffix(' / Left')
        denied('opposite start at occupied station', 'PT409',
               lambda: save(coach, opposite, 0, start_group(opposite, roster)))
        denied('left-start rejects right-side first rotation', '22023',
               lambda: save(manager, key, len(initial), [attempt(key, second)]))
        if key == left_fixed:
            denied('left-start rejects right-start perimeter direction', '22023',
                   lambda: save(manager, key, len(initial), [attempt(key, second, suffix=' · 4 · Left corner three')]))
        capture_rounds(manager, key, second, initial, rotations)
    first = capture_rounds(coach, long_hoop, roster, first, long_rotations, end=4)
    assert first[-2]['values']['count'] == '5'
    denied('long round five is active and blocks publication', 'PT409',
           lambda: command(coach, 'submit', state(owner)['session']['revision']))
    capture_rounds(coach, long_hoop, roster, first, long_rotations, start=5)
    result = command(coach, 'submit', state(owner)['session']['revision'])
    assert state(viewer)['document'] is None
    published = command(manager, 'review', result['session']['revision'], arg={'approve':True})
    assert state(viewer)['document_snapshot_id'] == published['session']['accepted_snapshot_id']
    accepted_rows = records(state(viewer))
    for hoop, rotation_set in [(long_hoop, long_rotations), (partner, long_rotations), (short_hoop, short_rotations), (repeat_hoop, fixed_rotations), (left_short, left_short_rounds), (left_fixed, left_fixed_rounds)]:
        assert [row['note'] for row in accepted_rows if row['note'].startswith(hoop+' · ')] == [
            f'{hoop} · {number} · {spot}' for number, spots in enumerate(rotation_set, 1) for spot in spots
        ]

    copy_id = uid()
    copied = deepcopy(plan)
    copied['session'].update(id=copy_id, title='TEST ONLY copied shooting practice')
    command(coach, 'create', 0, copied, session=copy_id)
    assert save(coach, long_hoop, 0, start_group(long_hoop, roster), session=copy_id)['count'] == 3
    def race_starts(stations):
        def claim(candidate):
            actor, key, player = candidate
            try:
                save(actor, key, 0, start_group(key, player), session=copy_id)
                return key
            except RuntimeError as error:
                assert str(error) == 'SQLSTATE PT409'
                return None
        with ThreadPoolExecutor(max_workers=2) as writers:
            winners = [key for key in writers.map(claim, stations) if key]
        assert len(winners) == 1
        return winners[0]

    winner = race_starts([(coach, short_hoop, roster), (manager, short_hoop + ' / Left', second)])
    other_left = repeat_hoop.replace('Hoop 1', 'Hoop 2') + ' / Left'
    player_winner = race_starts([(coach, repeat_hoop, roster), (manager, other_left, roster)])
    assert set(rpc(owner, 'web_session_state', p_team_id=team, p_session_id=copy_id)['spot_hoops']) == {long_hoop, winner, player_winner}
    assert len(records(state(viewer))) == len(accepted_rows)
    assert records(rpc(owner,'web_session_state',p_team_id=team,p_session_id=legacy_practice)) == records(legacy_snapshot)
    print('PASS planned 12/25 minute occurrences, seven and eight rotations, isolated copy and accepted player readback', flush=True)
    # A manager corrects a previously published plan without replacing its hoop history.
    before=state(manager)
    edited=deepcopy(before['document'])
    edited['session']['plan'][0]['instructions']='Start on the right'
    published=command(manager,'save_shared',before['session']['revision'],edited,{'assignment_revision':before['session']['assignment_revision']})
    assert published['session']['status']=='draft' and published['session']['accepted_snapshot_id']==published['session']['current_snapshot_id']
    assert state(viewer)['document_scope']=='accepted' and state(viewer)['document']==edited
    assert rpc(viewer,'web_plan_list',p_team_id=team,p_practice_id=practice)[0]['builder']['plan']==edited['session']['plan']
    denied('stale team save cannot overwrite plan', 'PT409', lambda: command(coach,'save_shared',before['session']['revision'],plan,{'assignment_revision':1}))
    denied('player cannot team save','42501',lambda:command(viewer,'save_shared',published['session']['revision'],edited,{'assignment_revision':1}))
    broken=deepcopy(edited);broken['session']['plan'].pop(0)
    denied('recorded shooting drill identity survives edits','22023',lambda:command(manager,'save_shared',published['session']['revision'],broken,{'assignment_revision':1}))
    redefined=deepcopy(edited);redefined['session']['plan'][0]['template']['version']+=1
    denied('used drill cannot be redefined','22023',lambda:command(manager,'save_shared',published['session']['revision'],redefined,{'assignment_revision':1}))
    assert records(state(viewer))==accepted_rows
    activity=dict(p_team_id=team,p_session_id=practice,p_command_id=uid(),p_name='Walk-through')
    activity_receipt=rpc(manager,'web_append_shared_practice_activity',**activity)
    assert rpc(manager,'web_append_shared_practice_activity',**activity)==activity_receipt
    assert records(state(viewer))[-1]['note']=='Walk-through'
    pending = state(owner)['practice_finish']['pending_hoops']
    rpc(owner, 'web_end_practice', p_team_id=team, p_session_id=practice,
        p_expected_revision=state(owner)['session']['revision'], p_allow_pending=True,
        p_expected_pending='{' + ','.join(pending) + '}')
    tally = dict(player_id=second, spot='Right corner three', makes=2, misses=1)
    assert rpc(owner, 'web_save_practice_shooting_tallies', p_team_id=team, p_session_id=practice,
               p_hoop=left_fixed, p_tallies=[tally]) == 1
    assert sql(f"select spot from public.web_practice_shooting_tallies where session_id='{practice}' and hoop='{left_fixed}'") == 'Right corner three'
    print('PASS left-start 12/25 rotation locations, opposite-side races, accepted chart inputs and historical tally', flush=True)

    practice=uid()
    new=deepcopy(plan);new['session']['id']=practice
    command(coach,'create_shared',0,new)
    assert state(viewer)['document']==new
    args=dict(p_team_id=team,p_session_id=practice,p_hoop=long_hoop,p_expected_count=0,
              p_observations=start_group(long_hoop,roster)+[attempt(long_hoop,roster,'1')],p_command_id=uid())
    ack=rpc(manager,'web_save_shared_spot_hoop',**args)
    assert len(records(state(viewer)))==4 and records(state(viewer))[-1]['values']['made']=='1'
    assert rpc(manager,'web_save_shared_spot_hoop',**args)==ack
    assert rpc(manager,'web_session_receipt',p_team_id=team,p_operation_id=args['p_command_id'])==ack
    denied('player cannot add hoop shots','42501',lambda:rpc(viewer,'web_save_shared_spot_hoop',**args))
    denied('hoop save preserves assignment','42501',lambda:rpc(coach,'web_save_shared_spot_hoop',**(args|{'p_command_id':uid()})))
    assert len(rpc(viewer,'web_plan_list',p_team_id=team,p_practice_id=practice))==1
    # An offline recorder can finish their already claimed hoop after the coach ends practice.
    base = dict(p_team_id=team, p_session_id=practice)
    def finish(actor, revision, allow=False, reviewed=None):
        return rpc(actor, 'web_end_practice', **base, p_expected_revision=revision,
                   p_allow_pending=allow, p_expected_pending=reviewed)
    devices={manager:uid(), coach:uid(), owner:uid()}
    def signoff(actor, hoop, count, token, reopen=False, device=None):
        return rpc(actor, 'web_reopen_practice_hoop' if reopen else 'web_confirm_practice_hoop',
                   **base, p_hoop=hoop, p_expected_count=count, p_expected_version=token, p_device_id=device or devices[actor])
    def shared_save(actor, hoop, count, rows, device=None):
        return rpc(actor, 'web_save_practice_station', **base, p_hoop=hoop, p_expected_count=count,
                   p_observations=rows, p_command_id=uid(), p_device_id=device or devices[actor], p_share=True)
    first_token = state(manager)['practice_finish']['hoop_versions'][long_hoop]
    denied('player cannot end practice', '42501', lambda: finish(viewer, 2))
    denied('another manager cannot confirm the recorder’s iPad', '42501', lambda: signoff(coach,long_hoop,4,first_token))
    denied('cannot sign off stale count', 'PT409', lambda: signoff(manager,long_hoop,3,first_token))
    assert signoff(manager,long_hoop,4,first_token)['confirmed_hoops']==[long_hoop]
    assert rpc(manager,'web_save_shared_spot_hoop',**args)==ack
    other_hoop = long_hoop.replace('Hoop 1','Hoop 2',1)
    shared_save(coach,other_hoop,0,start_group(other_hoop,second))
    other_token = state(coach)['practice_finish']['hoop_versions'][other_hoop]
    other_ipad=uid()
    denied('same account on another iPad cannot declare the original queue empty','PT409',
           lambda:signoff(coach,other_hoop,3,other_token,device=other_ipad))
    denied('same account on another iPad cannot start buffering at this claimed station','PT409',
           lambda:rpc(coach,'web_claim_practice_device',**base,p_hoop=other_hoop,p_device_id=other_ipad))
    denied('legacy client cannot update a bound recorder','PT409',
           lambda:rpc(coach,'web_save_shared_spot_hoop',**base,p_hoop=other_hoop,p_expected_count=3,
                      p_observations=[attempt(other_hoop,second)],p_command_id=uid()))
    denied('cannot take a station from an iPad with unsaved work','PT409',
           lambda:take_over(owner,other_hoop,state(owner)['session']['revision']))
    def accept_saved(actor, count=3, version=other_token):
        return rpc(actor,'web_acknowledge_practice_hoop',**base,p_hoop=other_hoop,p_expected_count=count,p_expected_version=version)
    denied('cannot acknowledge a running practice','PT409',lambda:accept_saved(owner))
    def tally(actor, values):
        return rpc(actor,'web_save_practice_shooting_tallies',**base,p_hoop=other_hoop,p_tallies=values)
    first_tally=dict(player_id=second,spot='Left wing three',makes=3,misses=2)
    corner=dict(player_id=second,spot='Left corner three',makes=2,misses=1)
    denied('a live practice cannot receive historical tallies','PT409',lambda:tally(owner,[first_tally]))
    active = state(viewer)['practice_finish']
    assert active['hoop_versions']=={} and active['pending_hoops']==[other_hoop] and not active['ended_at']
    latest = active['revision']
    denied('stale end cannot discard a recently claimed hoop','PT409',lambda:finish(owner,latest-1,True))
    denied('end needs explicit acknowledgement of pending hoop','PT409',lambda:finish(owner,latest))
    denied('partial end needs the exact pending list','PT409',lambda:finish(owner,latest,True,'{}'))
    ended = finish(owner,latest,True,'{'+other_hoop+'}')
    assert ended['ended_at'] and state(viewer)['practice_finish']['ended_at']==ended['ended_at']
    assert finish(owner,latest,True,'{'+other_hoop+'}')['ended_at']==ended['ended_at']
    before_tallies=records(state(viewer))
    denied('manager cannot add historical tallies','42501',lambda:tally(manager,[first_tally]))
    denied('player cannot add historical tallies','42501',lambda:tally(viewer,[first_tally]))
    denied('a member of another hoop cannot receive this tally','22023',lambda:tally(owner,[first_tally|dict(player_id=roster)]))
    assert tally(owner,[first_tally])==1 and tally(owner,[first_tally])==0
    denied('a conflicting batch must roll back atomically','PT409',lambda:tally(owner,[corner,first_tally|dict(makes=9)]))
    assert tally(owner,[corner])==1 and tally(owner,[corner,first_tally])==0
    assert records(state(viewer))==before_tallies
    def read_tally_count(actor):
        claims=sql(f"select jsonb_build_object('sub','{actor}','session_id',id,'exp',4102444800,'role','authenticated') from auth.sessions where user_id='{actor}' limit 1")
        return int(sql(f"begin;set local role authenticated;set local request.jwt.claims='{claims}';select count(spot) from public.web_practice_shooting_tallies where session_id='{practice}';commit;"))
    assert read_tally_count(viewer)==2 and read_tally_count(outsider)==0
    assert sql("select not has_function_privilege('authenticated','team_private.web_append_practice_tallies(uuid,uuid,text,jsonb,uuid)','EXECUTE') and not has_table_privilege('authenticated','public.web_practice_shooting_tallies','INSERT,UPDATE,DELETE')")=='t'
    print('PASS historical shooting totals are owner-only, atomic and idempotent; accepted readers see two tallies with original events intact',flush=True)
    stale=state(coach)
    denied('a stale plan save cannot change a completed report','PT409',
           lambda:command(coach,'save_shared',stale['session']['revision'],stale['document'],{'assignment_revision':1}))
    denied('a stale quick log cannot change a completed report','PT409',
           lambda:rpc(manager,'web_append_shared_practice_activity',**base,p_command_id=uid(),p_name='Late tap'))
    denied('closed station requires explicit reopen before a new save','PT409',
           lambda:shared_save(manager,long_hoop,4,[attempt(long_hoop,roster)]))
    denied('cannot start an unclaimed hoop after practice ends','PT409',
           lambda:shared_save(coach,'Hoop 3',0,start_group('Hoop 3',second)))
    assert state(viewer)['practice_finish']['acknowledgeable_hoops']=={}
    assert state(manager)['practice_finish']['acknowledgeable_hoops']=={}
    assert state(owner)['practice_finish']['acknowledgeable_hoops'][other_hoop]==dict(count=3,version=other_token)
    denied('unrelated manager cannot acknowledge saved entries','42501',lambda:accept_saved(manager))
    denied('player cannot acknowledge saved entries','42501',lambda:accept_saved(viewer))
    denied('stale count cannot be acknowledged','PT409',lambda:accept_saved(owner,2))
    denied('stale epoch cannot be acknowledged','PT409',lambda:accept_saved(owner,3,uid()))
    before_records=records(state(viewer))
    saved_status=accept_saved(coach)
    assert saved_status['acknowledged_hoops']==[other_hoop] and saved_status['pending_hoops']==[other_hoop]
    assert accept_saved(owner)['acknowledged_hoops']==[other_hoop] and state(viewer)['practice_finish']['acknowledged_hoops']==[other_hoop]
    assert records(state(viewer))==before_records and state(coach)['practice_finish']['hoop_versions'][other_hoop]==other_token
    denied('report acknowledgement never releases the original device','PT409',lambda:shared_save(coach,other_hoop,3,[attempt(other_hoop,second)],device=other_ipad))
    delayed = attempt(other_hoop,second,'1')
    late_args=dict(**base,p_hoop=other_hoop,p_expected_count=3,p_observations=[delayed],p_command_id=uid(),p_device_id=devices[coach],p_share=True)
    late_receipt=rpc(coach,'web_save_practice_station',**late_args)
    assert rpc(coach,'web_save_practice_station',**late_args)==late_receipt
    assert sum(o['id']==delayed['id'] for o in records(state(viewer)))==1
    assert state(viewer)['practice_finish']['acknowledged_hoops']==[]
    assert state(owner)['practice_finish']['acknowledgeable_hoops'][other_hoop]==dict(count=4,version=other_token)
    assert accept_saved(owner,4)['acknowledged_hoops']==[other_hoop]

    assert records(state(viewer))[-1]['id']==delayed['id'] and state(viewer)['practice_finish']['pending_hoops']==[other_hoop]
    assert not signoff(coach,other_hoop,4,other_token)['pending_hoops']
    assert state(viewer)['practice_finish']['confirmed_hoops']==sorted([long_hoop,other_hoop])
    # A confirmed station can move to a different iPad, but the old tab cannot finish its new queue.
    replacement=uid()
    reopened = signoff(manager,long_hoop,4,first_token,True,device=replacement)
    denied('former device cannot access reopened recording','PT409',
           lambda:signoff(manager,long_hoop,4,reopened['hoop_versions'][long_hoop]))
    denied('stale signoff cannot close a reopened station','PT409',lambda:signoff(manager,long_hoop,4,first_token,device=replacement))
    assert not signoff(manager,long_hoop,4,reopened['hoop_versions'][long_hoop],device=replacement)['pending_hoops']
    print('PASS partial report, late save, individual signoffs, explicit correction, replay and accepted player readback',flush=True)
    # A previously submitted plan can be fixed once, and clearing its last row cannot leave stale instructions current.
    practice=uid()
    new=deepcopy(plan);new['session']['id']=practice
    start=command(coach,'create',0,new)
    command(coach,'submit',start['session']['revision'])
    before=state(manager)
    command(manager,'save_shared',before['session']['revision'],new,{'assignment_revision':1})
    blank=deepcopy(new);blank['session']['plan']=[]
    command(manager,'save_shared',state(manager)['session']['revision'],blank,{'assignment_revision':1})
    old_plans=rpc(viewer,'web_plan_list',p_team_id=team,p_practice_id=practice)
    assert old_plans and not any(p['is_current'] for p in old_plans) and state(viewer)['document']['session']['plan']==[]
    base['p_session_id'] = practice
    rpc(coach,'web_append_shared_practice_activity',**base,p_command_id=uid(),p_name='Warm-up')
    ready = state(coach)
    # The practice belongs to the coach. Another manager can correct only the named completion.
    def activity_fix(state, label, withdraw=False, target=None):
        patched=deepcopy(state['document'])
        rows=patched['session']['observations']
        original=target or rows[-1]
        rows.append(original | dict(id=uid(),supersedes=original['id'],correctedAt=at,note=label,withdrawn=withdraw))
        return patched
    def save_fix(actor, baseline, patched):
        return command(actor,'save_shared',baseline['session']['revision'],patched,
                       {'assignment_revision':baseline['session']['assignment_revision']})
    original=records(ready)[-1]
    corrected=activity_fix(ready,'Warm-up and stretch')
    denied('player cannot edit a completed activity','42501',lambda:save_fix(viewer,ready,corrected))
    changed=deepcopy(corrected);changed['session']['title']='Unexpected change'
    denied('activity correction cannot smuggle a plan change','42501',lambda:save_fix(manager,ready,changed))
    changed=deepcopy(corrected);changed['session']['observations'][-1]['at']='2038-01-01T01:00:00Z'
    denied('activity correction preserves original activity time','42501',lambda:save_fix(manager,ready,changed))
    save_fix(manager,ready,corrected)
    ready=state(manager)
    assert records(state(viewer))[-1]['note']=='Warm-up and stretch'
    denied('a superseded log cannot be corrected twice','42501',
           lambda:save_fix(manager,ready,activity_fix(ready,'Again',target=original)))
    save_fix(manager,ready,activity_fix(ready,'Warm-up and stretch',True))
    ready=state(manager)
    assert records(state(viewer))[-1]['withdrawn']
    save_fix(manager,ready,activity_fix(ready,'Warm-up and stretch',False))
    ready=state(coach)
    assert not records(state(viewer))[-1]['withdrawn']
    assert finish(coach,ready['session']['revision'])['pending_hoops']==[]
    assert records(state(viewer))[-1]['note']=='Warm-up and stretch' and state(viewer)['practice_finish']['ended_at']
    denied('completed activity corrections stop after practice ends','PT409',
           lambda:save_fix(manager,ready,activity_fix(ready,'After end')))
    print('PASS cross-manager activity rename, undo, re-mark and safe rejection of other changes',flush=True)
    print('PASS activities-only practice can finish and reopen for a player',flush=True)
    # The same team lock orders finishing and first registration on an independent connection.
    practice=uid()
    base['p_session_id']=practice
    raced=deepcopy(plan);raced['session']['id']=practice
    command(coach,'create_shared',0,raced)
    from threading import Barrier
    ready_to_race=Barrier(2)
    def compete(operation):
        ready_to_race.wait(timeout=10)
        try:
            if operation=='finish':
                finish(owner,1)
            else:
                shared_save(manager,long_hoop,0,start_group(long_hoop,roster))
            return operation
        except RuntimeError as exc:
            assert 'PT409' in str(exc)
    with ThreadPoolExecutor(max_workers=2) as pool:
        winners=[winner for winner in pool.map(compete,['finish','start']) if winner]
    after=state(viewer)['practice_finish']
    assert len(winners)==1
    if winners==['finish']:
        assert after['ended_at'] and not after['pending_hoops']
    else:
        assert not after['ended_at'] and after['pending_hoops']==[long_hoop]
    print('PASS concurrent first device registration and End cannot produce a false complete report',flush=True)
    print('PASS immediate plan/hoop/activity sharing, historical editing, duplicate/stale saves and player restrictions',flush=True)



if __name__ == '__main__':
    import argparse, re, sys
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from recovery_drill import IsolatedPostgres
    parser=argparse.ArgumentParser(description=__doc__)
    group=parser.add_mutually_exclusive_group(required=True)
    group.add_argument('--pg-bin',type=Path);group.add_argument('--container')
    parser.add_argument('--recovery-output',type=Path,required=True)
    args=parser.parse_args()
    proof=json.loads((args.recovery_output/'receipt.json').read_text());source=proof['restored']
    assert proof.get('hostedRecovery') is False and proof.get('restoredRowsAndPoliciesEqual')
    assert re.fullmatch(r'teamstats_recovery_restored_[a-f0-9]{32}',source)
    pg=IsolatedPostgres(args.recovery_output,args.pg_bin,args.container)
    before=pg.snapshot(source);target='teamstats_web_permissions_'+uuid.uuid4().hex
    pg.run('createdb',['--template',source,target])
    def sql(text):
        try:return pg.sql(target,'\\set VERBOSITY verbose\n'+text)
        except RuntimeError:
            diagnostic=(args.recovery_output/'diagnostics.local.log').read_text()
            codes=re.findall(r'ERROR:  ([0-9A-Z]{5}):',diagnostic)
            raise RuntimeError('SQLSTATE '+(codes[-1] if codes else 'unknown')) from None
    pg.sql(target, Path(__file__).with_name('web_practice_activity.sql').read_text())
    pg.sql(target, Path(__file__).with_name('web_practice_players.sql').read_text())
    pg.sql(target, Path(__file__).with_name('web_announcements.sql').read_text())
    pg.sql(target, Path(__file__).with_name('web_game_save.sql').read_text())
    pg.sql(target, Path(__file__).with_name('web_game_roster.sql').read_text())
    pg.sql(target, Path(__file__).with_name('web_game_seats.sql').read_text())
    pg.sql(target, Path(__file__).with_name('web_game_report.sql').read_text())
    pg.sql(target, Path(__file__).with_name('web_stats_csv_export.sql').read_text())
    run(sql)
    assert pg.snapshot(source)==before
    print('Synthetic web permission contracts passed; original recovery fixture preserved.')
