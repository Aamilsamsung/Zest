// Licensed streaming catalogs and upload permissions must be validated before public launch.
// These five demo clips are publicly supplied by SoundHelix for audio demonstrations.
// Demo tracks and illustrative metadata are NOT a licensed mainstream music catalog.
export const tracks = [
  { id:"demo-1", title:"Horizon", artist:"Zest Demo Sessions", album:"The Listening Room", duration:"6:13", color:"#a7d89c", image:"https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=500&q=85", src:"https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3", mood:"Focus" },
  { id:"demo-2", title:"Afterglow", artist:"Zest Demo Sessions", album:"Night Drive", duration:"5:32", color:"#f2aa7d", image:"https://images.unsplash.com/photo-1519608487953-e999c86e7455?w=500&q=85", src:"https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3", mood:"Chill" },
  { id:"demo-3", title:"Midnight Motion", artist:"Zest Demo Sessions", album:"Night Drive", duration:"5:03", color:"#8a89bb", image:"https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=500&q=85", src:"https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3", mood:"Energy" },
  { id:"demo-4", title:"Daylight", artist:"Zest Demo Sessions", album:"The Listening Room", duration:"4:55", color:"#e8bd68", image:"https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=500&q=85", src:"https://www.soundhelix.com/examples/mp3/SoundHelix-Song-4.mp3", mood:"Focus" },
  { id:"demo-5", title:"Golden Hour", artist:"Zest Demo Sessions", album:"Easy Listening", duration:"6:07", color:"#81b4b1", image:"https://images.unsplash.com/photo-1500534623283-312aade485b7?w=500&q=85", src:"https://www.soundhelix.com/examples/mp3/SoundHelix-Song-5.mp3", mood:"Chill" }
];
export const collections = [
  {id:"focus",name:"Deep focus",detail:"For when you're locked in",image:"https://images.unsplash.com/photo-1519681393784-d120267933ba?w=600&q=85",ids:["demo-1","demo-4","demo-5"]},
  {id:"late",name:"After hours",detail:"A little room to breathe",image:"https://images.unsplash.com/photo-1519608487953-e999c86e7455?w=600&q=85",ids:["demo-2","demo-3","demo-5"]},
  {id:"energy",name:"In your element",detail:"Turn the energy up",image:"https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=600&q=85",ids:["demo-3","demo-1","demo-2"]},
  {id:"easy",name:"Slow mornings",detail:"Ease into the day",image:"https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=600&q=85",ids:["demo-4","demo-5","demo-2"]}
];
export const formatSeconds = seconds => {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  return `${Math.floor(seconds/60)}:${String(Math.floor(seconds%60)).padStart(2,"0")}`;
};
