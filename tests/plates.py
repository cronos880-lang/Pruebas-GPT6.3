import cadquery as cq
from pathlib import Path
Path("cases").mkdir(exist_ok=True)
p=cq.Workplane('XY').box(64,34,6).edges('|Z').fillet(4).faces('>Z').workplane().rect(50,22).vertices().cboreHole(3.2,6,2).faces('>Z').workplane().hole(12)
for name,obj in [('soporte',p),('ranura',p.cut(cq.Workplane('XY').center(16,0).slot2D(14,4).extrude(10,both=True))),('borde',p.edges('>Z').fillet(0.5))]:
 print(name,obj.val().Volume(),len(obj.val().Faces()))
 for angle in [0.15,0.45]:
  obj.val().copy().exportStl('cases/'+name+str(int(100*angle))+'.stl',tolerance=.01,angularTolerance=angle)

import cadquery as c, math
def plate():
 return c.Workplane("XY").box(50,40,8)
examples={'ciego':plate().faces('>Z').workplane().hole(5,4),'chaflan':plate().edges('>Z').chamfer(1),'circular':plate().faces('>Z').workplane().polarArray(12,0,360,6).hole(4),'avellanado':plate().faces('>Z').workplane().cskHole(5,9,90),'ejeX':plate().faces('>Z').workplane().hole(8).edges('>Z').fillet(.8).rotate((0,0,0),(0,1,0),90),'lineal':plate().faces('>Z').workplane().pushPoints([(-10,0),(0,0),(10,0)]).hole(5),'inclinado':plate().faces('>Z').workplane().hole(8).edges('>Z').fillet(.8).rotate((0,0,0),(1,1,0),33)}
for n,obj in examples.items():
 obj.val().exportStl('cases/'+n+'.stl',tolerance=.01,angularTolerance=.15)
 print(n,len(obj.val().Faces()),obj.val().Volume())
