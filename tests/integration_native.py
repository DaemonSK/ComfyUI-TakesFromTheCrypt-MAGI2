"""Optional offline CPU integration. Arguments: Mamad checkout, ComfyUI root, optional caption file."""
import sys,pathlib,os,asyncio,json,tempfile,importlib,types,queue,time,io,struct,hashlib
root = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
pack,core=map(lambda s: pathlib.Path(s).resolve(),sys.argv[1:3])
prompt=pathlib.Path(sys.argv[3]).resolve() if len(sys.argv)>3 else None
from src import scenes as bridge, library as L, media
def no_remote(e,a):
    if e=='socket.connect' and type(a[1])==tuple and a[1][0] not in ('127.0.0.1','::1'): raise RuntimeError('No remote connections during verification')
sys.addaudithook(no_remote)
with tempfile.TemporaryDirectory(prefix='mamad-preview-verify-') as tmp:
    sys.path.insert(0,str(core))
    sys.argv=['main.py']
    from comfy.cli_args import args
    args.cpu=True
    args.base_directory=tmp
    args.preview_size=96
    import runpy,av,logging
    import folder_paths
    sys.argv=[str(pack/'tests/test_scenes.py'),str(core)]
    test=runpy.run_path(sys.argv[0],run_name='__main__')
    import torch
    assert not torch.cuda.is_available()
    S,Scenes,Save,Decode,Vae,Sampler=[test[key] for key in ('S','Scenes','Save','Decode','Vae','sampler')]
    import nodes
    folder_paths.set_output_directory(tmp)
    folder_paths.set_input_directory(tmp)
    from src import bridge as compat
    assert compat.native() is S
    caption=prompt.read_text('utf-8-sig').strip() if prompt else 'A bird lands on the gate.'
    lib=L.Library(tmp)
    f=lib.change(dict(action='new',name='Último día • テスト'))
    def action(do,**kw):
        global f
        f=lib.change(dict(action=do,id=f['id'],revision=f['revision'],**kw))
    def run(text,seconds,source=None,restart=False,fps=12.5):
        global f,lib
        branch=f['id']
        job=dict(job=L.uid(),film=branch,scene=f['current'],source=source,prompt=text,seconds=seconds,
                 timed='# dynamic_layer' in text,metadata={'workflow':{'nodes':[]},'prompt':{'1':{'class_type':'test'}}})
        lib.acquire(branch)
        script,name,slot=bridge.prepare(lib,S,f,job)
        chosen,latent,seed,native=Scenes.make(script,name,S.AGAIN,slot,192,128,5.,Vae,fps=fps)
        assert chosen==text and native['number']==slot
        assert native['after']==(L.take(f,source)['native'] if source else '')
        drawn=Sampler(latent,slot)
        (images,), (sound,), (rate,)=Decode.decode([drawn],[Vae])
        Save.save(native,images,sound,drawn)
        if restart:
            lib.release(branch)
            lib=L.Library(tmp)
            f=lib.load(branch)
        else:
            f=bridge.capture(lib,job)
            lib.release(branch)
        r=L.take(f,job['job'])
        assert r['prompt']==text and r['source']==source and L.current(f)['active']==r['id']
        assert r['frames']==bridge.frame_count(seconds,rate)
        print(f"Native {slot} · Take {r['number']} · {r['frames']} frames at {rate:g} · {r['duration']:.2f} s")
        for ext in ('.mp4','.wav','.latent','.end.mkv','.json'):
            assert lib.file(f,r['id'],ext).is_file()
        return r['id']

    a=run('A',5)
    action('add')
    b=run('B',5,a)
    b2=run('B',5,a,restart=True)
    assert b!=b2 and L.take(f,b2)['prior']==b
    action('select',scene=f['current'],take=b)
    action('add')
    c=run(caption,10,b)
    action('add')
    cut=run('D',15)
    action('add')
    e=run('E',5,cut)
    assert L.take(f,e)['slot']==2
    for extra in (False,True):
        f=media.assemble(lib,S,dict(id=f['id'],revision=f['revision'],bin='Films/A test',embed=extra,prompts=extra))
        with av.open(str(lib.output/f['exports'][-1])) as stream:
            assert stream.streams.video[0].frames==63+63+125+188+63
            assert ('workflow' in stream.metadata)==extra
            print(f"Exported {stream.streams.video[0].frames} frames · {stream.duration/1e6:g} s · metadata {extra}")
    assert len(set(f['exports']))==2
    exports=f['exports']
    key=f['id']
    action('delete',confirm=f['name'])
    assert not lib.native(key).exists() and all((lib.output/name).is_file() for name in exports)
    f=lib.change(dict(action='new',name='Test at 25'))
    a=run('First',5,fps=25.)
    action('add')
    b=run('Second',5,a,fps=25.)
    f=media.assemble(lib,S,dict(id=f['id'],revision=f['revision'],bin='Films/25fps'))
    assert sum(t['frames'] for t in media.selected_takes(f))==250
    print('PASS: selected parents, two frame rates, retake, restart, cut, clean and tagged audio/video, deletion preserved exports.')
assert not os.path.exists(tmp)
