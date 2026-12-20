package org.linea.notes;
import android.app.*;
import android.content.*;
import android.database.*;
import android.os.*;
import android.net.Uri;
import android.webkit.*;
import android.provider.OpenableColumns;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import java.util.concurrent.ConcurrentHashMap;
import java.io.*;
import java.util.*;
import org.json.*;
public class Main extends Activity {
 WebView w; File root; String origin="https://linea.local/";
 public void onCreate(Bundle b){super.onCreate(b);
 if(!getPreferences(0).getBoolean("internal",false) && Build.VERSION.SDK_INT<=29 && checkSelfPermission("android.permission.WRITE_EXTERNAL_STORAGE")!=0)
 new AlertDialog.Builder(this).setTitle("Папка для книг").setMessage("Для работы с Documents/Linea на Android 10 нужен доступ к хранилищу. Внутреннюю библиотеку система удалит вместе с приложением.").setCancelable(false).setPositiveButton("Documents/Linea",(d,i)->requestPermissions(new String[]{"android.permission.WRITE_EXTERNAL_STORAGE"},1)).setNegativeButton("Внутренняя",(d,i)->{getPreferences(0).edit().putBoolean("internal",true).apply();start();}).show();
 else start();}
 public void onRequestPermissionsResult(int a,String[] b,int[] c){start();}
 void start(){
 root=Build.VERSION.SDK_INT<=29 && checkSelfPermission("android.permission.WRITE_EXTERNAL_STORAGE")==0?new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS),"Linea"):getExternalFilesDir(null);
 speech=new android.speech.tts.TextToSpeech(this,status->ready=status==0);root.mkdirs(); restore(); publish(); w=new WebView(this);if(android.os.Build.VERSION.SDK_INT>=34)w.setAutoHandwritingEnabled(false); setContentView(w);w.getSettings().setJavaScriptEnabled(true);w.getSettings().setDomStorageEnabled(true);w.getSettings().setAllowFileAccess(false);w.getSettings().setAllowContentAccess(false);w.setWebChromeClient(new WebChromeClient());
 w.addJavascriptInterface(new Bridge(),"Device");w.setWebViewClient(new WebViewClient(){
 public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
 public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
 try{Uri u=r.getUrl();if(!u.toString().startsWith(origin))throw new IOException();String p=u.getPath().substring(1);
 if(p.startsWith("data/")){String name=p.substring(5);InputStream in=open(name);long off=Long.parseLong(u.getQueryParameter("a")),len=Long.parseLong(u.getQueryParameter("n"));if(off>0){if(in instanceof FileInputStream)((FileInputStream)in).getChannel().position(off);else while(off>0){long k=in.skip(off);if(k<=0)throw new IOException();off-=k;}}
 return new WebResourceResponse("application/octet-stream",null,new FilterInputStream(in){long left=len;public int read(byte[] b,int o,int l)throws IOException{if(left<=0)return -1;int k=super.read(b,o,(int)Math.min(l,left));if(k>0)left-=k;return k;}public int read()throws IOException{return left-->0?super.read():-1;}});}
 if(!p.matches("[a-zA-Z0-9._-]+"))throw new IOException();
 return new WebResourceResponse(p.endsWith(".js")?"application/javascript":p.endsWith(".wasm")?"application/wasm":p.endsWith(".css")?"text/css":"text/html",p.endsWith(".wasm")?null:"UTF-8",getAssets().open(p));
 }catch(Exception e){return new WebResourceResponse("text/plain","UTF-8",404,"Missing",null,null);}}
 });w.loadUrl(origin+"index.html");}
 File file(String n)throws IOException{File f=new File(root,n);if(!root.getCanonicalFile().equals(f.getCanonicalFile().getParentFile())||n.startsWith(".")||n.contains("/"))throw new IOException();return f;}
 volatile Uri tree;
 final Map<String,Uri> entries=new ConcurrentHashMap<>(), dirs=new ConcurrentHashMap<>();
 final Map<String,String> versions=new ConcurrentHashMap<>();
 void publish(){try(FileOutputStream o=new FileOutputStream(new File(getExternalFilesDir(null),".active"))){String path=tree==null?root.toString().replace("/storage/emulated/0/","/sdcard/"):DocumentsContract.getTreeDocumentId(tree).replaceFirst("^primary:","/sdcard/");o.write(path.getBytes("UTF-8"));}catch(Exception ignored){}}
 void restore(){String s=getPreferences(0).getString("tree","");tree=s.isEmpty()?null:Uri.parse(s);}
 InputStream open(String n)throws IOException{Uri u=entries.get(n);if(u!=null)return getContentResolver().openInputStream(u);if(tree!=null)throw new IOException();return new FileInputStream(file(n));}
 String version(Uri u)throws IOException{try(Cursor c=getContentResolver().query(u,new String[]{Document.COLUMN_SIZE,Document.COLUMN_LAST_MODIFIED},null,null,null)){if(c==null||!c.moveToFirst())throw new IOException();return c.getLong(0)+"/"+c.getLong(1);}}
 void scan(Uri parent,String prefix,JSONArray result)throws Exception{
  if(prefix.length()>1800)return;
  dirs.put(prefix,parent);Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(tree,DocumentsContract.getDocumentId(parent));
  Map<String,Uri> sub=new LinkedHashMap<>();
  try(Cursor c=getContentResolver().query(children,new String[]{Document.COLUMN_DOCUMENT_ID,Document.COLUMN_DISPLAY_NAME,Document.COLUMN_MIME_TYPE,Document.COLUMN_SIZE,Document.COLUMN_LAST_MODIFIED},null,null,null)){
   if(c==null)throw new IOException();
   while(c.moveToNext()){
    String name=c.getString(1);if(name==null||name.startsWith(".")||name.contains("/"))continue;
    Uri u=DocumentsContract.buildDocumentUriUsingTree(tree,c.getString(0));String n=prefix+name;
    if(Document.MIME_TYPE_DIR.equals(c.getString(2))){sub.put(n+"/",u);continue;}
    if(!name.matches("(?i).+\\.(pdf|epub|fb2|djvu|djv|txt|html|htm|cbz|mobi|azw3|linea\\.json)"))continue;
    if(entries.containsKey(n))throw new IOException("Повторяющееся имя");
    entries.put(n,u);versions.put(n,c.getLong(3)+"/"+c.getLong(4));result.put(new JSONArray().put(n).put(c.getLong(3)).put(c.getLong(4)));
   }
  }
  for(Map.Entry<String,Uri> d:sub.entrySet())scan(d.getValue(),d.getKey(),result);
 }
 android.speech.tts.TextToSpeech speech;
 volatile boolean ready;
 protected void onDestroy(){if(speech!=null)speech.shutdown();super.onDestroy();}
 String parentOf(String n){return n.substring(0,n.lastIndexOf('/')+1);}
 boolean sameVersion(String n)throws IOException{if(tree!=null){Uri u=entries.get(n);return u!=null&&version(u).equals(versions.get(n));}File f=file(n);return f.isFile()&&(f.length()+"/"+f.lastModified()).equals(versions.get(n));}
 void renameOne(String from,String to)throws Exception{
 if(tree==null){File a=file(from),b=file(to);if(b.exists()||!a.renameTo(b))throw new IOException();}
 else{Uri src=entries.get(from);if(src==null||entries.containsKey(to))throw new IOException();
 String name=to.substring(to.lastIndexOf('/')+1);Uri result=DocumentsContract.renameDocument(getContentResolver(),src,name);
 if(result==null)throw new IOException();entries.remove(from);entries.put(to,result);}
 versions.put(to,versions.remove(from));}
 class Bridge{
 @JavascriptInterface public void scanBooks(String id){new Thread(()->{String result=list();js("scanBooksDone("+JSONObject.quote(id)+","+result+")");}).start();}

 @JavascriptInterface public void lookup(String kind,String text){runOnUiThread(()->{
 String base=kind.equals("translate")?"https://translate.google.com/?sl=auto&tl=ru&op=translate&text=":kind.equals("dict")?"https://ru.wiktionary.org/wiki/":"https://ru.wikipedia.org/wiki/";
 try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(base+Uri.encode(text))));}catch(Exception e){js("toast('Браузер недоступен')");}});}

 @JavascriptInterface public synchronized String move(String from,String to){
 try{String name=to.substring(to.lastIndexOf('/')+1);
 if(!from.matches("(?i).+\\.(pdf|epub|fb2|djvu|djv|txt|html|htm|cbz|mobi|azw3)")||!parentOf(from).equals(parentOf(to))||name.startsWith(".")||!to.endsWith(from.substring(from.lastIndexOf('.')))||versions.containsKey(to)||versions.containsKey(to+".linea.json"))return "Проверьте имя и папку";
 String a=from+".linea.json",b=to+".linea.json";boolean pair=versions.containsKey(a);
 if(!sameVersion(from)||(pair&&!sameVersion(a)))return "Файл изменился. Обновите список.";
 if(tree!=null){Uri parent=dirs.get(parentOf(from));try(Cursor c=getContentResolver().query(DocumentsContract.buildChildDocumentsUriUsingTree(tree,DocumentsContract.getDocumentId(parent)),new String[]{Document.COLUMN_DISPLAY_NAME},null,null,null)){if(c==null)throw new IOException();while(c.moveToNext()){String f=c.getString(0);if(name.equalsIgnoreCase(f)||(name+".linea.json").equalsIgnoreCase(f))return "Имя уже занято";}}}
 if(pair)renameOne(a,b);try{renameOne(from,to);}catch(Exception e){if(pair)renameOne(b,a);throw e;}return "";
 }catch(Exception e){return "Не удалось переименовать файл. Проверьте права на папку и обновите список.";}}

 @JavascriptInterface public void night(boolean dark){runOnUiThread(()->{getWindow().setStatusBarColor(dark?0xff191b1d:0xfffafaf9);getWindow().getDecorView().setSystemUiVisibility(dark?0:8192);getWindow().setNavigationBarColor(dark?0xff191b1d:0xff193931);});}
 @JavascriptInterface public void silence(){if(speech!=null)speech.stop();}
 @JavascriptInterface public boolean say(String text,float rate){if(!ready)return false;speech.stop();speech.setSpeechRate(rate);speech.setLanguage(text.matches(".*[А-Яа-я].*")?new Locale("ru","RU"):Locale.ENGLISH);for(int i=0;i<text.length();i+=3000)if(speech.speak(text.substring(i,Math.min(text.length(),i+3000)),android.speech.tts.TextToSpeech.QUEUE_ADD,null,"linea"+i)<0)return false;return true;}

 @JavascriptInterface public String path(){return tree==null?root.toString():DocumentsContract.getTreeDocumentId(tree);}
 @JavascriptInterface public boolean linked(){return tree!=null;}
 @JavascriptInterface public String folders(){return new JSONArray(dirs.keySet()).toString();}
 @JavascriptInterface public void choose(){runOnUiThread(()->startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION|Intent.FLAG_GRANT_PREFIX_URI_PERMISSION),3));}
 @JavascriptInterface public String roots(){JSONArray a=new JSONArray();for(UriPermission p:getContentResolver().getPersistedUriPermissions())if(DocumentsContract.isTreeUri(p.getUri()))a.put(DocumentsContract.getTreeDocumentId(p.getUri()));return a.toString();}
 @JavascriptInterface public void switchTo(String id){Uri next=null;for(UriPermission p:getContentResolver().getPersistedUriPermissions())if(DocumentsContract.isTreeUri(p.getUri())&&DocumentsContract.getTreeDocumentId(p.getUri()).equals(id))next=p.getUri();tree=next;publish();getPreferences(0).edit().putString("tree",tree==null?"":tree.toString()).apply();}
 @JavascriptInterface public synchronized String list(){try{JSONArray a=new JSONArray();entries.clear();dirs.clear();versions.clear();
 if(tree!=null)scan(DocumentsContract.buildDocumentUriUsingTree(tree,DocumentsContract.getTreeDocumentId(tree)),"",a);
 else{File[] fs=root.listFiles();if(fs!=null)for(File f:fs)if(f.isFile()){versions.put(f.getName(),f.length()+"/"+f.lastModified());a.put(new JSONArray().put(f.getName()).put(f.length()).put(f.lastModified()));}}return a.toString();}catch(Exception e){return "null";}}
 @JavascriptInterface public synchronized String save(String n,String s){try{if(!n.matches("(?i).+\\.(linea\\.json|annotations\\.md)"))throw new IOException();
 byte[] data=n.endsWith(".png")?android.util.Base64.decode(s,0):s.getBytes("UTF-8");
 if(tree!=null){Uri u=entries.get(n);
 if(u==null){int sep=n.lastIndexOf('/')+1;String name=n.substring(sep);Uri parent=dirs.get(n.substring(0,sep));if(parent==null||name.startsWith("."))throw new IOException();
 u=DocumentsContract.createDocument(getContentResolver(),parent,n.endsWith(".md")?"text/markdown":n.endsWith(".png")?"image/png":"application/json",name);
 if(u==null)throw new IOException();entries.put(n,u);}
 else if(!version(u).equals(versions.get(n)))return "Файл изменён извне. Сохраните текст под другим именем.";
 try(OutputStream out=getContentResolver().openOutputStream(u,"rwt")){out.write(data);out.flush();}versions.put(n,version(u));return "";}
 File f=file(n);String before=versions.get(n);if((f.exists()&&!(f.length()+"/"+f.lastModified()).equals(before))||(!f.exists()&&before!=null))return "Файл изменён извне. Обновите список или сохраните под другим именем.";
 File tmp=File.createTempFile(".part","",root);try(FileOutputStream o=new FileOutputStream(tmp)){o.write(data);o.getFD().sync();}if(!tmp.renameTo(f))throw new IOException();versions.put(n,f.length()+"/"+f.lastModified());return "";}catch(Exception e){return "Нет доступа к записи · "+n;}}
 @JavascriptInterface public void pick(){runOnUiThread(()->startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),2));}
 @JavascriptInterface public void quit(){runOnUiThread(()->finish());}
 }
 public void onActivityResult(int a,int b,Intent i){super.onActivityResult(a,b,i);if(b!=RESULT_OK||i==null)return;Uri u=i.getData();
 if(a==3){try{getContentResolver().takePersistableUriPermission(u,i.getFlags()&3);new Bridge().switchTo(DocumentsContract.getTreeDocumentId(u));js("vaultChanged()");}catch(Exception e){js("toast('Не удалось подключить папку')");}return;}
 new Thread(()->{
 try{String n;try(Cursor c=getContentResolver().query(u,null,null,null,null)){c.moveToFirst();n=c.getString(c.getColumnIndexOrThrow(OpenableColumns.DISPLAY_NAME));}
 if(!n.matches("(?i).+\\.(pdf|epub|fb2|djvu|djv|txt|html|htm|cbz|mobi|azw3)"))throw new IOException("Формат книги не поддерживается");
 File f=file(n);if(f.exists())throw new IOException("Такое имя уже есть в библиотеке");
 File tmp=File.createTempFile(".import","",root);try(InputStream in=getContentResolver().openInputStream(u);OutputStream out=new FileOutputStream(tmp)){byte[] buf=new byte[65536];int k;while((k=in.read(buf))!=-1)out.write(buf,0,k);}if(f.exists()||!tmp.renameTo(f))throw new IOException();
 js("imported("+JSONObject.quote(n)+")");}catch(Exception e){js("toast("+JSONObject.quote(e.toString())+")");}}).start();}
 void js(String s){runOnUiThread(()->w.evaluateJavascript(s,null));}
 public void onBackPressed(){if(w==null)finish();else js("back()");}
 protected void onPause(){if(w!=null)js("flush()");super.onPause();}
}
