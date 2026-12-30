import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { warnings, comparePair, sourceFor, escapeText, selected } from "../web/model.js";
import { timing, summary, graphTiming, applyRender } from "../web/timeline.js";
import { watchPreviews } from "../web/live.js";
import { mergeTurns, cardView, rememberAuto, referenceKey } from "../web/cards.js";
import { ensureUniqueWidgetName } from "../web/ui_helpers.js";

const z = (id,source = null) => ({id, active:id+"1", mode:source ? "continue":"cut",
    takes:[{id:id+"1",source,prompt:"same"}]});
const reel = () => ({id:"film",current:"c",scenes:[z("a"),z("b","a1"),z("c","b1"),z("d"),z("e","d1")]});

test("one selected take influences only its chain up to the cut", () => {
    const f = reel();
    assert.equal(sourceFor(f), "b1");
    assert.equal(sourceFor(f,true), "c1");
    assert.deepEqual([...warnings(f)],[]);
    const a=f.scenes[0];
    a.takes.push({id:"a2",source:null,prior:"a1"});
    a.active="a2";
    assert.deepEqual([...warnings(f)],["b","c"]);
    assert.deepEqual(comparePair(a).map(t=>t.id),["a1","a2"]);
    a.active="a1";
    assert.deepEqual([...warnings(f)],[]);
    f.scenes[1].removed=true;
    assert.deepEqual([...warnings(f)],["c"]);
    assert.equal(sourceFor(f),"a1");
    assert.equal(selected(a).id,"a1");
});

test("an edited take cannot be overwritten by the upstream done event", () => {
    const request = {role:"user",mode:"prompt",text:"Draft"};
    const answer = {role:"assistant",text:"Okay.",prompts:["old"]};
    const origin = {film:"film",scene:"c",turn:"x"};
    const old = [{...request,tm2Scene:origin},{...answer,prompts:["new"],tm2Edited:true}];
    const changed = mergeTurns(old,[request,answer],null);
    assert.deepEqual(changed[1].prompts,["new"]);
    assert.equal(changed[0].tm2Scene,origin);
    assert.equal(mergeTurns([], [request],{origin,at:0,text:"Draft"})[0].tm2Scene,origin);
    assert.equal(mergeTurns(old,[{...request,text:"Another"}],null)[0].tm2Scene,undefined);
});

test("two identical prompts are identified by their scene and take, including Auto", () => {
    const f=reel();
    const messages=[];
    const row=(scene,take)=>{
        messages.push({role:"user",text:"Auto"},{role:"assistant",prompts:["same"]});
        rememberAuto(messages,{film:"film",scene,turn:scene},take);
    };
    row("a","a1");row("c","c1");
    const upstream = messages.map(({tm2Scene, ...m})=>m);
    const merged = mergeTurns(messages,upstream,null);
    const cards=cardView(f,{messages:merged});
    assert.equal(cards.get(merged[1])[0].stale,true);
    assert.equal(cards.get(merged[3])[0].label,"Scene 03");
    assert.equal(cards.get(merged[3])[0].selected,"continued");
    f.scenes[0].removed=true;
    assert.equal(cardView(f,{messages}).get(messages[1])[0].label,"Removed scene");
});

test("kept references survive reopening, different media do not match", () => {
    const pins = {"in/red.png":"digest.png"};
    const orig=referenceKey([[{subfolder:"in",name:"red.png"}]],pins);
    assert.equal(orig,referenceKey([[{subfolder:"director_chat_kept/TM2-film",name:"digest.png"}]],pins));
    assert.notEqual(orig,referenceKey([[{subfolder:"in",name:"blue.png"}]],pins));
    assert.notEqual(orig,referenceKey([[{subfolder:"in",name:"red.png",label:"voice"}]],pins));
});

test("the frame count rounds up at the model rate, per scene", () => {
    assert.deepEqual(timing(5,12.5),{frames:63,length:5.04});
    assert.deepEqual(timing(15,12.5),{frames:188,length:15.04});
    assert.equal(timing(5,25).frames*2,250);
    const duration={widgets:[{name:"value",value:15}]};
    const director={id:24,inputs:[{name:"seconds_per_scene"}],getInputNode:()=>duration};
    const scenes={type:"MAGI2HomeScenes",inputs:[{name:"scenes"}],widgets:[{name:"fps",value:25}],getInputNode:()=>director};
    director.graph={nodes:[director,scenes]};
    assert.equal(graphTiming(director).length,15);
    assert.equal(graphTiming(director,10).frames,250);
});

test("one editable clip with three shots, local times, quotes and timing warnings", () => {
    const shot=(n,time)=>"### timeline_segments"+n+"\n#### segment_basic_info\ntimestamp_range: "+time+
        "\nsegment_description: A bead rolls.\ncomposition: Close view\n";
    const text="# global_layer\nduration: 10\n# dynamic_layer\n"+shot(1,"00:00.0-00:03.5")+
        shot(2,"00:03.5-00:06.8")+shot(3,"00:06.8-00:10.0")+
        "##### dialogue_lines1\ntimestamp: 00:07.0-00:08.0\ntext: Goodnight.\n";
    const {shots,warnings}=summary(text,10,true);
    assert.deepEqual(warnings,[]);
    assert.deepEqual(shots.map(s=>s.to),[3.5,6.8,10]);
    assert.match(shots[2].words,/Goodnight\./);
    assert.match(summary(text,9,true).warnings.join(" "),/Caption says/);
    const overlap=summary(text+"##### special_audio_events1\ntimestamp: 00:07.5-00:09.0\n",10,true);
    assert.match(overlap.warnings.join(" "),/try 8\.1s/);
    const late=summary(text.replace("00:08.0","00:12.0"),10,true);
    assert.match(late.warnings.join(" "),/outside/);
    assert.equal(summary("My own plain text.",10,false).sample,"My own plain text.");
});

test("only live frames for this job and sampler play, including repeated frames within one step", () => {
    const api=new EventTarget();
    const graph={nodes:[{id:10,type:"MAGI2HomeKSampler"}]};
    const frames=[], states=[];
    const progress={prompt_id:"abc",nodes:{10:{state:"running",prompt_id:"abc",node_id:"10",value:2,max:6}}};
    const frame={jobId:"abc",nodeId:"10",blob:new Blob(["x"],{type:"image/jpeg"})};
    let disconnected=0;
    const stop=watchPreviews(api,graph,"abc",(blob,v,max)=>frames.push([v,max]),()=>disconnected++,10,
        (v,max)=>states.push([v,max]));
    const emit=(type,detail)=>api.dispatchEvent(Object.assign(new Event(type),{detail}));
    const send=(fields={})=>emit("b_preview_with_metadata",{...frame,...fields});
    send();
    emit("progress_state",progress);
    send({jobId:"another"});send({nodeId:"9"});send({blob:new Blob(["bad"])});
    send();send();send();
    emit("progress_state",{...progress,nodes:{}});
    send();
    emit("reconnecting");
    emit("progress_state",progress);
    send();
    stop();
    assert.deepEqual(frames,[[2,6],[2,6],[2,6]]);
    assert.deepEqual(states,[[2,6]]);
    assert.equal(disconnected,1);
});

test("a retake validates all original controls before changing anything", () => {
    const model={type:"MAGI2HomeLoadModel",widgets:[{name:"experts",value:"original"}]};
    const director={graph:{getNodeById:id=>String(id)==="5"?model:null}};
    assert.throws(()=>applyRender(director,{"5":{type:model.type,values:{experts:"another"}},"7":{type:"missing"}}));
    assert.equal(model.widgets[0].value,"original");
    assert.equal(ensureUniqueWidgetName({widgets:[{name:"widget"}]},"widget"),"widget_1");
    assert.equal(escapeText('<">'),"&lt;&quot;&gt;");
});

test("exactly one clean Linux Mint example with consistent links and local settings", () => {
    const dir=new URL("../example_workflows/",import.meta.url);
    const examples=readdirSync(dir).filter(p=>p.endsWith(".json"));
    assert.equal(examples.length,1);
    assert.match(examples[0],/Pine.*Linux Mint/);
    const raw=readFileSync(new URL(examples[0],dir),"utf8");
    const graph=JSON.parse(raw);
    const node=id=>graph.nodes.find(n=>n.id===id);
    assert.equal(node(24).type,"TFTC_MAGI2_Director");
    assert.equal(node(24).properties.m2chat_auto,0);
    assert.equal(node(24).widgets_values[3],"");
    assert.equal(node(24).properties.tm2_film,undefined);
    assert.equal(node(7).type,"MAGI2HomeScenes");
    assert.equal(node(22).widgets_values[0],15);
    assert.equal(node(19).widgets_values[0],"http://127.0.0.1:11434");
    assert.equal(node(19).widgets_values[2],"");
    assert.equal(node(10).widgets_values[2],6);
    assert.equal(node(12).widgets_values[1],true);
    assert.equal(node(34).type,"MAGI2HomeSaveScene");
    assert.doesNotMatch(raw,/SimpleH3|TFTC_Director|[A-Za-z]:\\\\|\/home\/|_chat_kept/);
    for(const [id,from,out,to,slot,type] of graph.links){
        const source=node(from).outputs[out], target=node(to).inputs[slot];
        assert(source.links.includes(id));
        assert.equal(target.link,id);
        assert.equal(type,source.type);
        assert(type.split(",").some(member=>target.type.split(",").includes(member)) || target.type==="*" || type==="*",
               type+" → "+target.type+" in link "+id);
    }
});
