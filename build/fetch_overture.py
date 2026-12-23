import pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.compute as pc, pyarrow.parquet as pq, sys, time, os
R=sys.argv[1]
fs.initialize_s3(fs.S3LogLevel.Error)
kw={}
f=fs.S3FileSystem(anonymous=True,region='us-west-2',proxy_options=os.environ.get('HTTPS_PROXY'),tls_ca_file_path='/root/.ccr/ca-bundle.crt')
X0,Y0,X1,Y1=15.74,50.18,15.98,50.39
flt=(pc.field('bbox','xmin')<X1)&(pc.field('bbox','xmax')>X0)&(pc.field('bbox','ymin')<Y1)&(pc.field('bbox','ymax')>Y0)
for t,th in {'segment':'transportation','building':'buildings','land_use':'base','land':'base','land_cover':'base','water':'base','infrastructure':'base','division':'divisions'}.items():
    if os.path.exists(f'{R}/{t}.parquet'): continue
    s=time.time()
    try:
        d=ds.dataset(f'overturemaps-us-west-2/release/2026-12-16.0/theme={th}/type={t}/',filesystem=f,format='parquet')
        tb=d.to_table(filter=flt); pq.write_table(tb,f'{R}/{t}.parquet')
        print(t,tb.num_rows,tb.column_names,round(time.time()-s),flush=True)
    except Exception as e: print(t,'ERR',str(e)[:500],flush=True)
