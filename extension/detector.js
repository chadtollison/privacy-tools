// Built by extension/build.py from engine.js, names.js and english-rules.js. Do not edit.
// Rules-only PII detection: names, emails, phones, street addresses, SSNs, cards (Luhn),
// IBANs (checksum), IP addresses, ID numbers, API keys and personal dates. No network access, no model.
(() => {
// Built by scripts/make_names.py (names from Faker's person lists, MIT licence). Do not edit.
// First names that are also everyday English words are left out.
const FIRST_NAMES = new Set('Aachal Aadhya Aadi Aahana Aaliyah Aarav Aarini Aarna Aarnav Aaron Aarush Aarón Aashi Aayush Abbas Abbie Abdul Abdullah Abeer Abel Abelardo Abha Abhimanyu Abhiram Abigail Abigaíl Abilio Abraham Abram Abril Achille Achim Ada Adalbert Adalberto Adam Adamo Adela Adelaida Adelardo Adelasia Adelbert Adele Adelgunde Adelheid Adelia Adelina Adelinde Adeline Adelmo Adem Adina Aditya Adolf Adolfine Adolfo Adora Adoración Adrian Adriana Adriane Adriano Adrien Adrienne Adrián Advaith Advay Advik Advika Adweta Adya Adán Adèle Adélaïde Aenne Agapito Agastya Agata Agatha Agathe Agnes Agnieszka Agnolo Agnès Agostino Agustina Agustín Ahmad Ahmed Ahmet Aida Aiden Aimee Aimé Aimée Ainara Ainoa Aishani Aitana Aitor Akshay Alain Alan Alana Alba Alban Albano Alberico Albert Albertine Alberto Albin Albina Albino Albrecht Alcides Alderano Aldo Aldonza Ale Alec Alejandra Alejandro Alejo Aleksandar Aleksander Aleksandr Aleksandra Aleksej Alena Alessandra Alessandro Alessia Alessio Alex Alexa Alexander Alexandra Alexandre Alexandria Alexandrie Alexandros Alexei Alexej Alexia Alexis Alf Alfio Alfons Alfonso Alfred Alfredo Ali Alice Alicia Alicja Alida Alina Aline Alisha Alison Alix Alka Alla Allan Allana Allegra Allen Allison Alma Almudena Almut Almuth Alois Aloisia Alondra Alonso Aloys Alphons Alphonse Alvaro Alvin Alwin Alwina Alwine Alyssa Alícia Amada Amadeo Amado Amador Amaira Amalia Amalie Amancio Amanda Amando Amara Amarilis Amaro Amaya Ambrosio Amedeo Amelia Amelie Amico Amin Amina Amir Amira Amleto Amol Amor Amparo Amrita Amruta Amy Amélie América Américo Amílcar Ana Anabel Anacleto Anamika Anastasia Anastasie Anastasio Anastasios Anatol Anatoli Anatolij Anay Anaïs Andre Andrea Andreas Andree Andrei Andrej Andres Andrew Andrey Andrzej André Andrée Andrés Andy Anel Aneta Anett Anette Angela Angelica Angelika Angelina Angelino Angelique Angelita Angelo Angie Angélica Ani Anica Anika Anirudh Anita Anja Anjali Anka Anke Anmol Ann Anna Annabel Annaliese Annalisa Annamaria Anne Annedore Annegret Annegrete Annekatrin Anneke Annelene Anneli Annelie Annelies Anneliese Annelise Annelore Annemarie Annemie Annemijn Annerose Annett Annetta Annette Anni Annibale Annie Annika Annita Annunziata Anny Anouk Ansaldo Anselm Anselma Anselmo Ansgar Ansh Anthony Antje Anto Antoine Antoinette Anton Antonella Antonello Antonia Antonie Antonietta Antonina Antonino Antonio Antonios Antonius Antony Antônio Anunciación Anusha Anvi Anya Aníbal Apolinar Apollonia Apolonia Apostolos Araceli Aradhana Arcelia Aria Ariadna Ariana Ariane Aribert Arie Ariel Arif Arin Aristides Arjun Armando Armida Armin Arnaldo Arnaude Arnd Arndt Arne Arnfried Arnim Arno Arnold Arnulf Arnulfo Aroa Aron Arsenio Artemio Arthur Artur Arturo Arunima Arya Aryan Arzu Aránzazu Asafe Ascensión Asdrubal Ashlee Ashleigh Ashley Asta Astrid Asunción Atenulf Athanasios Atharv Ati Atilio Attila Audrey Augusta Auguste Augustin Augusto Aurelia Aureliano Aurelio Aurore Aurélie Avi Avni Axel Aya Ayaan Ayden Ayla Aylin Aylla Aynur Ayoub Ayse Aysel Ayten Ayush Ayushman Azaan Azad Azahar Azahara Azeglio Azeneth Aziz Azra Azucena Babett Babette Baccio Bachittar Baghyawati Bahadurjit Bailey Bakhshi Baldassare Baldomero Balduino Baldur Balendra Balhaar Baljiwan Baltasar Balthasar Balvan Balveer Banjeet Barbara Barkha Barry Bart Bartholomäus Bartolomeo Bartolomé Bas Basilio Bastiaan Bastian Baudelio Bautista Bayram Beata Beate Beatrice Beatrix Beatriz Beau Becky Begoña Bekir Bela Belen Belinda Bella Belén Benedetto Benedikt Benicio Benigna Benigno Benita Benito Benjamim Benjamin Benjamín Benno Benoît Bente Benthe Bento Benvenuto Benício Beppe Berat Berend Berenice Berit Bernabé Bernadette Bernard Bernarda Bernardino Bernardita Bernardo Bernd Berndt Bernfried Bernhard Bernhardine Bernt Bernward Bert Berta Bertha Berthold Berto Bertold Bertram Bertrand Beth Bethan Bethany Betina Betti Bettina Betty Beverley Beverly Bhanumati Bhavani Bhavika Bhavini Bhavna Bhavya Biagio Bianca Bianka Bibi Bibiana Bienvenida Bilal Billy Bimala Bina Birger Birgid Birgit Birgitt Birgitta Birte Birthe Bishakha Bjorn Björn Blake Blanca Blanka Blas Boaz Bobby Bodo Bogdan Bonifacio Bonnie Boris Borja Bozena Brad Bradley Brady Bram Brandi Brandon Brandy Branka Branko Brayan Breanna Brenda Brendan Breno Brent Brett Brian Briana Brianna Bridget Brigitta Brigitte Brijesh Brinda Brita Britt Britta Brittany Brittney Brooke Bruce Bruna Brunhild Brunhilde Bruni Brunilda Bruno Bryan Bryce Brígida Buenaventura Burckhard Burghard Burkard Burkhard Burkhardt Bárbara Bärbel Caio Caitlin Caitlyn Calcedonio Caleb Calebe Calista Calisto Calixta Calixto Callum Calogero Calvin Cameron Camila Camilla Camille Camillo Camilo Canan Candace Candela Candelaria Candelario Candelas Candice Capucine Caren Caridad Carin Carina Carl Carla Carlijn Carlito Carlo Carlos Carlota Carly Carmela Carmelita Carmelo Carmina Carmine Carola Carole Carolin Caroline Carolyn Carrie Carsten Casandra Casemiro Casey Casper Cassandra Cassidy Cassie Catalina Catarina Caterina Catharina Catherine Cathleen Cathrin Cathy Cato Catrin Cauã Cauê Cayetana Cayetano Cebrián Cecilia Cecilio Cecília Ceferino Celal Celestina Celestino Celia Celso Cemal Cemil Cengiz Centa Cesar Cesare Cetin Ceylin Chaaya Chad Chaitaly Chaitanya Chakradev Chakradhar Chakrika Chaman Chameli Champak Chanakya Chanchal Chandani Chandran Chandresh Chantal Charan Charita Charlene Charles Charlie Charo Charvi Chasmum Chatresh Chatura Chavvi Chelo Chelsey Chema Cheryl Cheyenne Chiara Chita Chloe Chloé Chloë Chris Christa Christel Christelle Christiana Christiane Christie Christin Christina Christine Christl Christof Christoph Christophe Christopher Christos Christy Chucho Chus Chuy Cilli Cilly Cindy Cintia Cipriano Ciriaco Cirillo Cirino Ciro Ciríaco Citlali Claas Claire Clara Clare Clarence Clarice Clarisa Clarissa Claude Claudia Claudine Claudio Claudius Claus Clayton Clelia Clemens Clemente Clementina Cleto Clifford Clinton Clive Cloe Clotilde Cläre Clémence Clímaco Cody Cole Colette Colin Colleen Collin Colton Coluccio Concepción Concetta Concha Conchita Connie Connor Conny Conor Conrad Conrado Constantin Constanza Constanze Consuela Consuelo Cora Cordula Corey Corina Corinna Corinne Coriolano Cornelia Cornelio Cornelis Cornelius Corrado Cory Cosima Cosimo Cosme Costantino Costanzo Courtney Craig Crescencia Cristal Cristian Cristina Cristobal Cristóbal Cruz Curro Curt Curtis Custodia Custodio Cynthia Czeslaw Cándida Cándido Cäcilia Cäcilie Cécile Célina Céline César Daan Dafne Dagmar Dagobert Dajana Dakota Daksh Daksha Dakshesh Dalaja Dalbir Dalia Dalila Dalton Damaris Damian Damiano Damien Damini Damián Damon Damyanti Dan Dana Dani Danica Daniel Daniela Daniele Danielle Danilo Danique Daniël Danny Dante Danuta Daphne Daria Darika Darin Dario Darius Dariusz Darko Darlene Darpan Darrell Darren Darryl Darsh Daryl Darío Dave Davi David Dayamai Dayita Dean Deanna Debbie Deborah Debra Declan Deepa Delfina Delfino Delia Demetrio Demi Denis Denise Dennis Denny Derek Derrick Desiderio Desiree Detlef Detlev Devansh Devika Devin Devon Dewi Dex Dhriti Dhruv Diana Diane Diedrich Diego Dierk Dieter Diethard Diethelm Diether Dietlind Dietlinde Dietmar Dietrich Dillon Dimas Dimitri Dimitrios Dina Dino Diogo Dion Dionigi Dionisia Dionisio Dipta Dirk Ditmar Dittmar Divya Diya Dogan Dom Domenico Dominga Domingo Dominic Dominik Dominique Domitila Donald Donata Donatella Donatello Donato Donna Dora Doreen Dorina Doris Dorit Dorita Dorle Dorota Dorotea Dorothe Dorothea Dorothee Dorothy Dorothée Douglas Dragan Dragica Drago Duane Duilio Dulce Duncan Dunja Durante Dursun Dusan Dustin Duuk Dwayne Dylan Dylano Débora Dörte Dörthe Eberhard Eberhardt Eckard Eckart Eckehard Eckhard Eckhardt Eckhart Ecrin Edda Eddie Edelbert Edelgard Edelmira Edelmiro Edeltraud Edeltraut Edeltrud Edgar Edgardo Edhitha Edith Editha Edmund Edmundo Edoardo Edu Eduard Eduarda Eduardo Edward Edwin Eesha Efraín Egbert Eggert Egon Ehrenfried Ehrentraud Ehrhard Eileen Eiravati Eitel Ekaja Ekalinga Ekani Ekansh Ekanta Ekantika Ekapad Ekaraj Ekaterina Ekavir Ekbal Ekiya Ekkehard Ekkehart Ekrem Ekta Eladio Elaine Elba Eleanor Eleanora Elena Eleni Elenore Eleonora Eleonore Eleuterio Elfi Elfie Elfriede Eli Eliana Elias Elif Eligia Eligio Elijah Elin Eline Elisa Elisabet Elisabeth Elise Eliseo Eliza Elizabeth Elize Elke Ella Elladio Ellen Elli Ellie Ellinor Elliot Elliott Elly Elma Elmar Elmo Eloah Elodia Eloisa Eloy Eloá Eloísa Elpidio Elsa Elsbeth Elvia Elvira Elwira Elzbieta Elías Ema Emanuel Emanuella Emanuelly Emelina Emigdio Emil Emilia Emiliana Emiliano Emilie Emilio Emilly Emily Emin Emine Emir Emma Emmanuel Emmanuelle Emmerich Emmi Emmy Emperatriz Encarna Encarnacion Encarnación Encarnita Engelbert Engin Ennio Enno Enrico Enrique Enver Enzio Enzo Epifanio Eraldo Erasmo Ercan Erdal Erdmute Erdogan Erhard Erhardt Eric Erica Erich Erick Erik Erika Erin Erkan Ermanno Ermenegildo Ermes Erna Ernest Ernestine Ernesto Ernst Erol Erwin Eshana Esila Esmee Esmeralda Esmée Esparta Espartaco Esperanza Espiridión Esteban Estefanía Estela Ester Esther Estrella Etelvina Ethan Etta Ettore Eufemia Eugen Eugene Eugenia Eugenie Eugenio Eugène Eulalia Eusebia Eusebio Eustaquio Eutimio Eutropio Eva Evamaria Evan Evangelia Evangelina Evangelista Evangelos Evaristo Evelia Evelien Evelin Eveline Evelio Evelyn Evelyne Evi Evie Evita Evy Ewa Ewald Ezequiel Ezio Faas Fabia Fabian Fabiana Fabienne Fabio Fabiola Fabián Fabiënne Fabricio Fabrizia Fabrizio Fadime Falak Falan Falguni Falk Falko Fanny Faqid Faraj Faras Farhan Fariq Faris Faruk Fatih Fatima Fatma Faustino Fausto Fay Faye Febe Fedde Fedele Federica Federico Federigo Fedor Felicia Feliciana Feliciano Felicidad Felicitas Feline Felipa Felipe Felisa Felix Felizitas Fem Femke Fenna Fenne Ferdi Ferdinand Ferdinando Ferenc Fermín Fernanda Fernando Fiamma Fidel Fidela Fien Fiene Filippa Filippo Filiz Filomena Finn Fiona Fiorenzo Fiorino Fitan Fito Fiyaz Flavia Flavio Fleur Floortje Flor Flora Florencia Florencio Florentina Florentine Florentino Florian Florina Florinda Floris Folker Folkert Fortunata Fortunato Frado Franca Frances Francesca Francesco Francis Francisca Francisco Franck Franco Francoise Franjo Franka Franklin Franz Franziska François Françoise Frauke Fred Freddy Frederic Frederick Frederik Frederike Frederique Fredi Fredo Fredy Freia Freya Frida Fridolin Frieda Friedbert Friedemann Frieder Friedericke Friederike Friedhelm Friedhilde Friedhold Friedl Friedlinde Friedo Friedrich Frithjof Fritz Frédéric Frédérique Fulgencio Fulvio Fátima Féline Félix Gabi Gabino Gabor Gabriel Gabriela Gabriele Gabriella Gabrielle Gabrielly Gaby Gael Gaetano Gagan Gail Galasso Galina Galo Ganga Gareth Garima Garrett Garry Gary Gaspar Gaspare Gastone Gastón Gaurang Gaurangi Gaurav Gauri Gaurika Gautam Gautami Gavin Gayathri Gebhard Geert Geetika Gelsomina Gema Gemma Genaro Geneviève Genoveva Geoffrey Georg George Georges Georgina Georgine Georgios Gerald Geraldine Geraldo Gerard Gerardo Gerd Gerda Gerdi Gereon Gerfried Gerhard Gerhardt Gerhart Gerhild Gerlind Gerlinde Germana Germán Gernot Gero Gerold Gerolf Geronimo Gerrit Gert Gerta Gerti Gertraud Gertraude Gertraut Gertrud Gertrude Gertrudis Gervasio Gerwin Gerónimo Gesa Gesche Gesine Geza Giacinto Giacobbe Giacomo Giada Giampaolo Giampiero Gian Giancarlo Gianfrancesco Gianfranco Gianluca Gianluigi Gianmarco Gianna Gianni Gianpaolo Gianpietro Giel Giesela Gijs Gil Gilbert Gilberto Gilda Gilles Gillian Gina Gino Gioacchino Gioachino Gioele Gioffre Gionata Giorgia Giorgio Giosuè Giovanna Giovanni Girik Girindra Girish Girolamo Gisa Gisbert Gisela Gislinde Gitta Gitte Giulia Giuliana Giuliano Giulietta Giulio Giuseppe Giuseppina Giustino Glauco Glenda Glenn Gloria Godofredo Goffredo Gonzalo Gopal Goran Gordana Gordon Gottfried Gotthard Gotthilf Gotthold Gottlieb Gottlob Goyo Gracia Graciana Graciano Graciela Graeme Graham Graziano Graziella Grazyna Greca Greco Greg Gregg Gregor Gregorio Gregory Greta Gretchen Grete Gretel Gretl Griselda Grzegorz Grégoire Guadalupe Guarino Gudrun Gudula Guenter Guenther Guglielmo Guido Guilherme Guillaume Guillermina Guillermo Guiomar Guiseppe Gunar Gunbir Gunda Gundel Gundi Gundolf Gundula Guneet Gunhild Gunnar Gunter Gunther Guntram Gustav Gustavo Gusti Guus Guusje Gwendolyn Gérard Gönül Götz Gülay Gülsen Gülten Günter Günther Hadassa Hagen Hailey Hajo Hakan Haley Halil Halina Hamsini Hamza Hanife Hanna Hannah Hannchen Hanne Hannelore Hannes Hanni Hanno Hanns Hanny Hans Hansgeorg Hansjoachim Hansjörg Hansjürgen Hanspeter Harald Hardik Hardy Harinakshi Harini Harish Harita Harold Haroldo Harri Harriet Harrison Harro Harry Harshil Hartmut Hartmuth Hartwig Hasan Hassan Hasso Hatice Hayden Haydée Hayley Heather Hector Hedda Hedi Hedwig Hedy Heide Heidelinde Heidelore Heidemarie Heiderose Heidi Heidrun Heike Heiko Heimo Heiner Heinfried Heini Heino Heinrich Heinz Heitor Helen Helena Helene Helfried Helga Helge Heliodoro Hellena Hellmut Hellmuth Helma Helmar Helmtrud Helmut Helmuth Heloisa Heloísa Hema Hemal Hemang Hemangini Hemani Hendrik Henner Henni Henning Henny Henri Henriette Henrik Henrike Henrique Henry Henryk Heraclio Herbert Herberto Heribert Heriberto Herlinde Herma Hermann Hermelinda Hermenegildo Hermine Herminia Herminio Hernando Hernán Herrmann Herta Hertha Herwig Hidde Hilario Hilary Hilda Hildburg Hilde Hildegard Hildegart Hildegund Hildegunde Hilma Hilmar Hiltraud Hiltrud Hinrich Hipólito Hiral Hitesh Holger Hollie Holm Homero Honoré Horacio Horst Hortense Hortensia Howard Hredhaan Hritik Hubert Hubertine Hubertus Hugh Hugo Hugues Hulda Humberto Héctor Hélène Hülya Hüseyin Iain Ian Ibrahim Ibán Ida Idika Ignacia Ignacio Ignatz Ignaz Ignazio Igor Ijaya Ikbal Iker Ikshita Ilaria Ildefonso Ildiko Ileana Ilhan Ilias Ilija Ilja Ilka Ilona Ilonka Ilse Imaran Imelda Imke Immo Imran Imre Ina Inaya Indali Indira Indrajit Ines Inga Ingbert Inge Ingeborg Ingeburg Ingelore Ingetraud Ingetraut Ingmar Ingo Ingolf Ingrid Ingried Inka Inken Inmaculada Inna Inocencio Insa Inès Inés Ioannis Iolanda Ippazio Ira Irena Irene Irina Irma Irmela Irmengard Irmgard Irmhild Irmi Irmingard Irmtraud Irmtraut Irmtrud Irya Isaac Isabel Isabela Isabell Isabella Isabelle Isabelly Isadora Isaiah Isaque Isaura Isaías Ise Isha Ishaan Ishani Ishanvi Ishita Ishwar Isidor Isidora Isidoro Isidro Ismael Ismail Ismet Isolde Istvan Itzel Itziar Ivan Ivana Ivanka Ivo Ivonne Iván Iwan Iwona Ize Jacek Jacinta Jacinto Jackie Jaclyn Jacob Jacobo Jacopo Jacqueline Jacques Jadwiga Jafet Jagat Jagdish Jagrati Jagvi Jai Jaime Jairaj Jake Jakob Jalsa James Jamie Jana Janaki Janani Jane Janet Janett Janette Janice Janin Janina Janine Janko Jann Janna Janne Janos Januja Janus Janusz Janya Jaqueline Jared Jari Jaroslav Jaroslaw Jasmijn Jasmin Jasmina Jasmine Jasmit Jason Jasper Jatin Javi Javier Javiera Jayda Jayden Jaylinn Jayne Jayson Jean Jeanette Jeanne Jeannette Jeannine Jeet Jeevika Jeff Jeffery Jeffrey Jelena Jelle Jelte Jemma Jenaro Jenna Jennifer Jenny Jens Jente Jeremiah Jeremy Jeremías Jermaine Jerome Jerry Jerzy Jerónimo Jesper Jesse Jessica Jessika Jesus Jesusa Jesús Jhalak Jill Jillian Jim Jimena Jimmy Jinthe Jip Jiri Joachim Joan Joana Joann Joanna Joanne Joaquim Joaquina Joaquín Jobst Jocelyn Jochem Jochen Jodi Jodie Jody Joe Joel Joep Joerg Joey Johan Johann Johanna Johanne Johannes John Johnathan Johnny Jolanda Jolanta Jolanthe Jolie Jolijn Jon Jonas Jonatan Jonathan Jonathon Jonás Joost Jordana Jordi Jordy Jordán Jorge Joris Jorn Jort Jos Jose Josef Josefa Josefina Josefine Josep Joseph Josephine Josette Josh Joshua Josip Jost Josué José Joséphine Jovan Jovita Joyce Jozef João Joël Joëlle Juan Juana Juanita Juanito Judith Judy Juergen Jules Julia Julian Juliana Juliane Julie Julien Julieta Juliette Julio Julius Julián Juri Jurij Jurre Justin Justina Justine Justus Jutta Juul Jyoti Jérôme Jörg Jörgen Jörn Júlia Jürgen Kabir Kai Kaique Kaitlin Kaitlyn Kala Kalpit Kamala Kamil Kamilly Kamya Kara Karan Karen Kari Karin Karina Karl Karla Karlfried Karlheinz Karlijn Karola Karolin Karolina Karoline Karsten Kashish Kashvi Kasimir Kaspar Kata Katalin Katarina Katarzyna Kate Katelyn Katerina Katharina Katharine Katherina Katherine Kathi Kathleen Kathrin Kathryn Kathy Kati Katie Katja Katrin Katrina Katy Kavya Kay Kayla Kaylee Kayleigh Kazim Keano Keith Kelli Kellie Kelly Kelsey Kemal Kenan Kendra Kenneth Kent Kerri Kerry Kerstin Kevin Keya Kiaan Kian Kiara Kieran Kike Kiki Kilian Kimberley Kimberly Kira Kirk Kirsten Kirstin Kirsty Klaas Klara Klaudia Klaus Klemens Klothilde Kläre Knud Knut Koen Konrad Konstantin Konstantinos Konstanze Korbinian Kordula Korinna Kornelia Kornelius Kreszentia Kreszenz Kriemhild Krish Krisha Krishna Krista Kristen Kristi Kristian Kristiane Kristie Kristin Kristina Kristine Kristopher Kristy Kritika Krystal Krystyna Krzysztof Kunibert Kunigunda Kunigunde Kuno Kurt Kyan Kyano Kyara Kyle Kylie Kyra Käte Käthe Käthi Laban Lacey Ladislaus Ladli Laetitia Laila Lajita Laksh Lakshit Lakshmi Lalo Lambert Lamberto Lana Lance Lando Lara Larissa Larry Lars Laszlo Latasha Latoya Laura Laure Laureano Lauren Laurence Laurens Laurent Laurenz Lauretta Laurie Lavanya Lavínia Lawrence Lazzaro Laís Lea Leah Leander Leandra Leandro Leanne Leela Leena Leif Leigh Leila Leire Lekha Lena Lene Leni Lenn Leo Leocadia Leocadio Leokadia Leonard Leonardo Leoncio Leone Leonel Leonhard Leonid Leonie Leonor Leonore Leopold Leopoldine Leopoldo Leroy Lesley Leslie Leszek Leticia Letizia Letícia Levi Lewis Leyla Leyre León Lia Liam Liana Liane Liberto Libni Licia Lidia Lidija Lidwina Lieke Liesa Liesbeth Lieschen Liesel Lieselotte Lieve Ligia Lila Lili Lilia Lilian Liliana Liliane Lilija Lilla Lilli Lilly Lilo Lina Linda Linde Lindsay Lindsey Linn Lino Linus Lioba Lipika Lisa Lisandro Lisanne Lisbeth Lise Liselotte Lisette Lissi Lissy Livia Livio Liz Liza Lize Lizz Lizzy Ljiljana Ljubica Ljudmila Lodovico Loek Loes Logan Lohit Loida Lois Lola Lolita Loni Lonnie Lopa Lope Loredana Lorena Lorenz Lorenza Lorenzo Loreto Loretta Lori Lorraine Lothar Lotte Lotti Louis Louise Lourdes Loïs Luan Luana Luara Luc Luca Lucas Lucca Luce Luchino Lucho Lucia Luciana Luciano Lucie Lucila Lucio Lucrezia Lucy Lucía Ludger Ludmila Ludmilla Ludovica Ludovico Ludwig Ludwina Luigi Luigina Luis Luisa Luise Luisina Luitgard Luiza Luka Lukas Luke Luna Lunna Lupe Lupita Lutz Luuk Luzia Luzie Luís Luísa Lydia Lynda Lynn Lynne Lázaro Léo Léon Lívia Maaike Maanas Maanav Maarten Maartje Macarena Macaria Macario Mackenzie Madeleine Madelief Madeline Madhav Madhavi Madlen Mads Magarete Magda Magdalena Magdalene Maggie Magnus Magret Magrit Mahika Mahmoud Mahmut Maik Maike Maite Maitê Maja Makayla Malcolm Malena Malgorzata Malik Mallory Malte Mamen Manan Manbir Mandy Manfred Manja Manola Manolo Manon Manthan Manu Manuel Manuela Manuelita Manuella Manya Mara Marc Marcantonio Marcel Marcela Marcelino Marcella Marcelle Marcello Marcelo Marcia Marcial Marciano Marcio Marco Marcos Marcus Mareen Mareike Mareile Marek Maren Marga Margaret Margareta Margarete Margaretha Margarethe Margarita Margaud Margaux Margherita Margit Margita Margitta Margot Margret Margrit Marguerite Maria Mariah Marian Mariana Mariane Marianela Marianna Marianne Mariano Maribel Marica Maricela Maricruz Marie Mariechen Mariele Marieluise Marietta Marija Marijan Marijn Marika Marilyn Marino Marinus Mario Mariola Marion Marisa Marisela Marisol Marissa Maristela Marit Marita Maritta Marius Mariusz Marjan Marko Markus Marleen Marlen Marlene Marlies Marliese Marlis Marta Marten Martha Marthe Martin Martina Martine Martino Martirio Martyn Martín Marvin Mary Maryam Maryse Marzena María Mason Massimiliano Massimo Mateo Mateus Matheus Mathew Mathias Mathijs Mathilde Matilda Matilde Mato Matteo Matthew Matthias Matthieu Matthijs Matthäus Mattia Mattias Matías Maud Maura Maureen Maurice Mauricio Maurilio Maurits Maurizio Mauro Maxi Maxim Maximiano Maximilian Maximiliano Maximino Maxwell Maya Maysa Mayte Mckenzie Meagan Mechthild Mechthilde Mechtild Meera Mees Megan Megha Meghan Meghana Mehdi Mehmet Meik Meike Meinhard Meinolf Meinrad Mekhala Melania Melanie Melchor Melina Melinda Melisa Melissa Melita Melitta Melle Melvin Meral Merche Meredith Merel Merijn Merle Meryem Mesut Metin Mette Mia Micaela Micha Michael Michaela Michaele Michail Micheal Michel Michela Michelangelo Michele Micheletto Michelle Michelotto Michèle Mick Miguel Miguela Mijo Mika Mikayla Mike Mikhail Mila Milagros Milan Milena Milica Milka Milo Milos Milou Mina Mindy Minerva Minna Miodrag Mira Miranda Mirco Mireia Mirella Miriam Mirja Mirjam Mirjana Mirko Miroslav Miroslaw Miroslawa Mirta Mirte Mirthe Mitali Mitchell Mitesh Mitzy Modesta Modesto Mohamed Mohammad Mohammed Mohini Moisés Molly Mona Monica Monika Monique Monja Montserrat Morena Moreno Morgan Moritz Morris Mugdha Muhammed Muharrem Murat Murilo Mustafa Muzaffer Myriam Myrthe Máxima Máximo Mónica Nachiket Nacho Nacio Nada Nadeschda Nadeshda Nadia Nadin Nadine Nadja Naksh Nakul Nancy Nandini Nando Nanni Naomi Napoleone Narcisa Narciso Natali Natalia Natalie Natalija Natalio Natalja Natanael Natascha Natasha Nath Nathalie Nathan Nathaniel Natividad Natália Naud Naveen Nayara Nayeli Nazaret Nazario Necati Nedda Neel Neelima Neha Neil Nelli Nelly Nerea Nereida Nermin Netra Nevenka Nicanor Niccolò Nicholas Nichole Nick Nico Nicodemo Nicola Nicolai Nicolas Nicolasa Nicolaus Nicole Nicoletta Nicolás Nicolò Nidhi Nidia Nidra Niek Niels Nienke Nieves Nigel Nihal Niharika Nikita Nikki Niklas Niko Nikola Nikolai Nikolaj Nikolaos Nikolas Nikolaus Nilda Nilima Nilo Nils Nimrat Nina Ninetta Nino Ninthe Nirja Nisa Nisha Nitara Nitesh Noa Noah Noelia Noemí Noor Noortje Nora Norah Norbert Norberto Norma Norman Notburga Noud Nout Noé Noémi Noël Noëlle Nuran Nuray Nurettin Nuri Nuria Nurten Nydia Nynke Nélida Néstor Obdulia Octavia Octavio Océane Oda Odalis Odalys Odette Odika Oeshi Ofelia Ojas Ojasvi Olaf Olalla Olav Olegario Olena Olga Olimpia Oliver Olivia Olivie Olivier Olívia Omaja Omar Omisha Omkaar Omya Oni Onkar Onofre Onveer Orazio Oreste Orhan Oriana Orinder Ornella Ortrud Ortrun Ortwin Oscar Osha Oskar Osman Osvaldo Oswald Oswaldo Oswin Otfried Othmar Otilia Otmar Ottavio Ottfried Ottilie Ottmar Otto Ottokar Ottomar Ottone Otávio Ovidio Oviya Owen Oxana Pablo Paca Paco Pacífica Pahal Paige Pallavi Palmira Paloma Pam Pamela Pancho Panfilo Panini Paola Paoletta Paolo Paride Parker Parth Pascal Pascale Pascual Pascuala Pasqual Pasquale Pastora Patric Patricia Patricio Patrick Patrik Patrizia Patrizio Patty Paul Paula Paulette Paulina Pauline Paulino Paulo Pavani Pavel Pawel Pedro Peggy Pelayo Pellegrino Pepe Pepijn Pepita Pepito Perla Perlita Pero Perry Petar Peter Petra Petrona Petros Phileine Philip Philipp Philippe Phillip Philomena Phyllis Pia Piedad Pien Pierangelo Piergiorgio Piergiuseppe Pierina Pierluigi Piermaria Piero Pierpaolo Pierre Piersanti Pieter Pietra Pietro Pili Pim Pina Piotr Pippa Pirmin Pius Pleun Plinio Plácido Polina Pompeo Pomponio Poncio Pooja Porfirio Pranav Praneel Pranit Pratyush Preston Primitiva Primitivo Priscila Priscilla Prisha Priska Priya Prudencia Prudencio Puccio Puk Purificación Pushti Pánfilo Pénélope Pía Pío Qabil Qadim Qarin Qasim Quincy Quinn Quinten Quinty Quique Quirino Qushi Raagini Rabea Rachael Rachana Rachel Rachit Rachita Radha Radhika Radmila Rael Rafa Rafael Rafaela Rafaél Raffaele Raffaella Raffaellino Raffaello Raghav Rahel Raik Raimondo Raimund Raimundo Rainer Raisa Raissa Rajata Rajeshri Raksha Ralf Ralph Ramazan Ramiro Ramon Ramona Ramón Ranbir Randall Randolf Randy Ranieri Ranveer Raphael Raphaela Raquel Raul Ravi Ravy Rayaan Rayan Raymond Raymund Raúl Rebeca Rebecca Rebekah Rebekka Recep Reece Regina Reginald Regine Rehaan Reimar Reimer Reimund Reina Reinald Reinaldo Reiner Reingard Reinhard Reinhardt Reinhart Reinhild Reinhilde Reinhold Rembrandt Remedios Remigio Remo Rena Renan Renata Renate Renato Rene Renee Reni Rens Renske Renzo René Renée Resi Reva Reyansh Reyes Reyna Reynaldo Reza Rhavi Rhonda Rhys Ria Ricarda Ricardo Riccardo Ricciotti Richard Rick Rickey Ricky Rico Ridhi Rigo Rik Riley Rishi Rita Riya Riza Roan Robby Robert Roberta Roberto Robyn Rocco Rochus Rocío Roderich Rodney Rodolfo Rodrigo Rogelio Roger Rohan Roland Rolando Roldán Rolf Roman Romana Romeo Romina Romolo Romuald Romy Román Ron Ronald Ronaldo Ronith Ronnie Ronny Roos Roque Rosa Rosalia Rosalie Rosalina Rosalinda Rosalinde Rosalva Rosalía Rosaria Rosario Rosaura Rosel Roselinde Rosemarie Rosemary Rosenda Rosendo Rosi Rosie Rosina Rosita Rosl Rosmarie Ross Rossana Roswita Roswitha Rotraud Rotraut Rouven Rowan Roxana Roy Ruben Rubén Rudi Rudolf Rudolph Rudra Rufina Rufino Ruggero Ruggiero Rupert Ruperta Ruperto Rushil Russell Ruth Ruthild Ruy Ryan Ryszard Régulo Rémy Rómulo Rüdiger Saanvi Saar Saban Sabas Sabatino Sabina Sabine Sabri Sabrina Sachi Sahin Sai Saksham Salih Sally Salma Salomé Salomón Salud Salvador Salvatore Salvi Sam Samaksh Samanta Samantha Samar Samarth Samesh Sami Samir Samira Samu Samuel Sanaya Sancho Sandalio Sander Sandor Sandra Sandro Sanne Sante Santiago Santino Santos Sanya Sara Sarah Sarina Sarita Sarthak Saskia Sathvik Saturnina Saturnino Saumya Saverio Scott Sean Sebastiaan Sebastian Sebastiano Sebastián Sedat Segismundo Selena Selim Selina Selma Sem Semra Senn Senna Senol Senta Sepp Serafina Serafín Serena Serge Sergei Sergej Sergio Sergius Serpil Sessa Seth Seve Severiano Severin Severino Severo Sevim Shane Shannon Shari Sharon Shaun Shaurya Shawn Shawna Sheena Sheila Shelby Shelia Shelley Shelly Sheri Sherri Sherry Sheryl Shirley Shivani Shivansh Shravya Sian Sibel Sibilla Sibille Sibylla Sibylle Siddharth Siegbert Siegfried Sieghard Sieglinde Siegmar Siegmund Siegrid Siegried Siegrun Siegward Siem Sienna Sigfrido Sigfried Sigismund Siglinde Sigmar Sigmund Sigrid Sigrun Sigurd Sil Silja Silke Silva Silvana Silvano Silvester Silvestre Silvestro Silvia Silvio Simon Simona Simone Simonetta Simón Sina Sinaida Siya Sjoerd Slavica Slavko Slawomir Slobodan Sneha Socorro Sofia Sofie Sofía Soledad Solveig Songül Sonia Sonja Sonya Sophia Sophie Soraya Sosimo Spencer Stacey Stacie Stacy Stan Stanislaus Stanislav Stanislaw Stanley Stavros Stef Stefan Stefani Stefania Stefanie Stefano Steffen Steffi Stella Sten Stephan Stephanie Stephany Stephen Sterre Steve Steven Stewart Stijn Stilla Stjepan Stuart Stéphane Stéphanie Sudiksha Suhani Susan Susana Susanita Susann Susanna Susanne Suse Susi Suus Suzanne Suze Svea Sven Svenja Svetlana Swantje Swen Swetlana Sybilla Sybille Sylke Sylvana Sylvester Sylvia Sylvie Sylvio Sylwia Sébastien Sönke Sören Sükrü Süleyman Tabea Tabitha Tadeo Tadeusz Tamanna Tamara Tami Tammie Tammy Tanay Tania Tanish Tanja Tanmayi Tanner Tanveer Tanvi Tanya Tara Tarak Tasha Tassilo Tatiana Tatjana Taylor Tecla Teerth Tejas Telemaco Telmo Telse Temistocle Teo Teobaldo Teodora Teodoro Teodosio Tere Terence Teresa Teresita Terrance Terrence Terri Terry Tess Tessa Teun Teófila Teófilo Thaddäus Thales Thea Theda Thekla Theo Theobald Theodor Theodora Theodore Theodoro Theodoros Theresa Therese Theresia Thiago Thibault Thibaut Thierry Thies Thijmen Thijn Thijs Thilo Thom Thomas Thoralf Thorben Thorsten Théo Théodore Théophile Thérèse Tibor Tiburcio Tiffany Tijmen Tijn Tijs Tillmann Tilly Tilman Tilmann Tilo Tim Timm Timo Timoteo Timothy Timothée Tina Tino Tirza Tito Tiziana Tiziano Tobias Toby Todd Tom Tomas Tomasa Tomasz Tomislav Tommy Tomás Toni Tonia Tonino Tony Tonya Toralf Torben Toribio Torquato Torsten Toño Tracey Traci Tracie Tracy Traude Traudel Traudl Traugott Traute Travis Trevor Tricia Trini Tripti Tristan Tristán Triveni Triya Troy Trude Trudel Trudi Tullio Turvi Twan Tycho Tygo Tyler Tyrone Tülay Türkan Ubaldo Uberto Ubika Ucchal Udant Udarsh Udo Udyati Ugo Ugolino Ulf Uli Ulises Ulla Ullrich Ulrich Ulrike Umang Umberto Undine Unnati Unni Upadhriti Upasna Upkaar Upma Urbano Uriel Urishilla Urmi Urs Ursel Ursula Urszula Urte Urvashi Urvi Uschi Uta Ute Utkarsh Utz Uwe Vadim Vaishnavi Vajèn Valentijn Valentim Valentin Valentina Valentín Valeri Valeria Valerie Valerij Valerio Valero Valeska Valérie Vamakshi Vanesa Vanessa Vansha Vanya Varenya Varsha Vasana Vasatika Vasco Vassilios Vasudha Veda Vedant Vedhika Vedika Veer Veerle Veit Veli Venancio Venceslás Vera Verena Vernon Veronica Veronika Veronique Verónica Vesna Vicenta Vicente Vicki Vickie Victoire Victor Victoriano Victorino Vidal Vidhi Vigo Vihaan Viktor Viktoria Vilma Vinaya Vince Vincent Vincentio Vincenza Vincenzo Vinicio Vinicius Vinko Vinzenz Vinícius Viola Violeta Violetta Viraj Virgilio Virginie Viridiana Visitación Vitali Vito Vitor Vittoria Vittorio Vitus Vitória Vivaan Viviana Viviane Vladimir Vlado Volker Volkhard Volkmar Vrinda Vrishti Vritti Vyanjana Véronique Víctor Wahab Waida Wakeeta Walburga Waldemar Waldtraut Walentina Walfried Walli Wally Walter Walther Waltraud Waltraut Waltrud Wanda Warda Warhi Warinder Warjas Warren Watika Wayne Wazir Wencke Wendelin Wendolin Wendy Wenke Wenzel Wera Werner Wesley Wessel Whitney Wibke Widisha Wiebke Wieland Wieslaw Wigbert Wilfredo Wilfrido Wilfried Wilfriede Wilhelm Wilhelmine Willem Willfried Willi William Willibald Willibert Willie Willy Wilma Wiltrud Winfried Wishi Witold Wladimir Wojciech Woldemar Wolfgang Wolfhard Wolfram Wout Wouter Wriddhish Wridesh Wulf Wyatt Wálter Xalak Xaver Xavi Xavier Xenia Ximena Xiomara Xiti Yachana Yadavi Yagnesh Yago Yahvi Yaiza Yamini Yan Yara Yasemin Yash Yashasvi Yashawini Yashica Yashoda Yashodhara Yashvi Yasmin Yasmine Yassin Yasti Yatan Yatin Yauvani Yeni Yesenia Yfke Yilmaz Yinthe Yochana Yolanda Yoshita Youssef Yug Yuri Yuridia Yusuf Yutika Yuvraj Yves Yvette Yvonne Yésica Yéssica Zacarías Zacharie Zachary Zaid Zaida Zaira Zaitra Zakaria Zansi Zara Zarna Zashil Zayan Zayyan Zbigniew Zdenka Zdravko Zeferino Zehaan Zehra Zeki Zeljko Zenon Zenta Zeynep Zilmil Zinal Zita Zlatko Zoe Zoey Zofia Zoltan Zoraida Zoran Zoé Zoë África Ágata Ágatha Águeda Álvaro Ámbar Ángel Ángela Ángeles Áurea Änne Édgar Édith Édouard Élisabeth Élise Élodie Éléonore Émile Émilie Éric Étienne Íngrid Ísis Íñigo Óliver Óscar Úrsula'.split(' '));
const LAST_NAMES = new Set('Aalts Aarden Aarts Abad Abascal Abatantuono Abate Abba Abbagnale Abbott Abella Abellán Abrego Abreu Abril Accardo Acedo Acerbi Acero Acevedo Acharya Ackermann Acosta Acuña Adadia Adam Adame Adams Adelaar Adinolfi Adkins Adler Adolph Adriaansen Adriaensdr Adriaense Adryaens Adán Aeije Aertsz Agarwal Agate Agazzi Aggarwal Agnesi Agostinelli Agostini Agrawal Aguado Aguayo Agudo Aguilar Aguilera Aguiló Aguirre Agullo Agustí Agustín Ahluwalia Ahmed Ahuja Ajello Akhtar Alarcón Alba Alberdi Albero Alberola Albers Albert Albertini Alberto Alboni Albuquerque Alcala Alcalde Alcalá Alcaraz Alcolea Alcántar Alcántara Alcázar Aldobrandi Alegre Alegria Alejandro Alemany Alemán Alexander Alexandre Alfaro Alfieri Alfonsi Alfonso Ali Aliaga Alighieri Allain Allan Allard Allen Aller Allison Almagià Almagro Almansa Almanza Almaraz Almazán Almeida Almonte Aloisio Alonso Alonzi Alonzo Alpaidis Alsina Altamirano Altera Alva Alvarado Alvarez Alves Amador Amaldi Amalrada Amat Amato Amaya Amble Amigó Ammaniti Amo Amor Amores Amorós Anand Anastasi Anaya Anders Andersen Anderson Andra Andrade Andre Andreotti Andreozzi Andres Andreu Andrews Andrés Angeli Angiolello Anglada Anguiano Anguillara Anguissola Anguita Angulo Anichini Anne Ansems Antelami Anthony Antoine Antonacci Antonelli Antonello Antonetti Antonini Antonioni Antonucci Antón Antúnez Aparecida Aparicio Apodaca Aponte Aporti Appelman Apte Aragonés Aragão Aragón Aramburu Arana Aranda Araujo Araújo Arce Archer Archuleta Arco Arcos Arellano Arenas Arens Arent Arevalo Argan Argentero Argenti Argento Arguello Argurio Arias Ariasso Ariens Ariosto Ariza Ariño Arjona Armani Armas Armellini Armendáriz Armengol Armenta Armstrong Arnaiz Arnal Arnau Arnaud Arnold Aroca Arora Arranz Arredondo Arregui Arreola Arriaga Arribas Arrieta Arroyo Arteaga Artigas Arts Arya Arévalo Aschman Asenjo Asensio Ashley Ashton Asmundo Asprucci Atienza Atkins Atkinson Atwal Atzler Aubert Aubry Auger Aulenti Aumann Aurora Austermühle Austin Avery Avila Avilés Avogadro Ayala Ayers Ayllón Ayuso Azcona Azevedo Aznar Azorin Babati Babato Babbo Babu Baca Bachmann Backer Bacosi Badal Badami Badillo Badoer Badoglio Badía Baena Baeza Baggio Baglioni Bahena Bahl Bahri Bail Bailey Bailly Bains Baird Bajaj Bajamonti Bajardi Bajwa Baker Bakker Bakshi Bal Bala Balaguer Balakrishnan Balan Balasubramanian Balay Balbi Balbo Balderas Baldwin Bali Ball Balla Ballard Ballester Ballesteros Balotelli Bandello Bandi Banerjee Banik Banks Bansal Baquero Baracca Barad Barajas Baral Barba Barbarigo Barbe Barber Barberini Barbero Barberá Barbier Barbosa Barcaccia Barcella Barceló Barco Barela Barents Barese Baresi Baria Barillaro Barker Barkholz Barlow Barman Barnes Barnett Baroffio Baron Barozzi Barr Barracco Barragán Barral Barranco Barraza Barre Barreda Barrena Barrera Barreto Barrett Barrientos Barriga Barrio Barrios Barron Barros Barroso Barry Barsanti Bartels Barth Barthelemy Bartlett Bartoli Bartolomé Barton Barzini Baró Barón Bas Basadonna Basak Bass Bassi Basso Bastiaanse Bastiaense Bastida Basu Bataglia Batalla Bates Bath Batista Batlle Batra Batta Battaglia Battelli Battisti Baudry Bauer Baum Bautista Bauzà Bava Bave Bawa Baxter Bayo Bayona Bayón Bazin Bazzi Baños Bañuelos Bean Beard Beasley Beccaria Beccheria Becerra Becht Beck Becker Beckmann Bedi Beekman Beer Beernink Beffa Begum Behl Beier Beijring Bejarano Bekbergen Belda Bell Bellemans Belletini Bellido Bellini Bello Bellocchio Bellucci Bellò Belmonte Belpere Beltran Beltrán Bembo Ben Benard Benavent Benavente Benavides Benavídez Bender Benedetti Benet Benigni Benitez Benito Benjamin Bennett Benoit Benson Benthin Bentley Benton Benussi Benítez Beourgeois Bera Berends Berendse Berengario Berenguer Berg Berger Bergoglio Berlusconi Bermejo Bermudez Bermúdez Bernaards Bernad Bernal Bernard Bernardi Bernardini Bernat Bernetti Bernier Bernini Berrocal Berry Berrè Berríos Bersani Berthelot Bertho Bertin Bertoli Bertolucci Bertoni Bertrand Bertrán Besnard Besson Best Bettin Bettoni Bevan Bevilacqua Beyer Bezemer Bhagat Bhakta Bhalla Bhandari Bhardwaj Bhargava Bhasin Bhat Bhatia Bhatnagar Bhatt Bhattacharyya Bhatti Bhavsar Biagi Biagiotti Bianchi Bianchini Bibi Bien Bierstraten Biggen Bignami Bignardi Bigot Bijlsma Bilbao Billung Binaghi Binner Bir Birch Bird Birnbaum Bishop Biswas Bixio Blaak Black Blackburn Blackwell Blair Blake Blanc Blanca Blanch Blanchard Blanchet Blanco Blanes Blankenship Blasco Blasi Blazquez Blees Bleijenberg Blevins Blewanus Blin Bloch Bloemendaal Blokland Blom Blondel Blonk Blot Blázquez Blümel Boada Boaga Boase Bobal Bocca Boccaccio Boccherini Boccioni Bocelli Boddaugh Bodin Bodoni Boer Boers Boeser Boetet Boezio Bohlander Bohnbach Boiardo Boitani Boito Boix Bolander Bolaños Boldù Bolkesteijn Bolnbach Bolton Bolzmann Bombieri Bompiani Bonanno Bonatti Bonaventura Bonbach Bond Bondumier Bonet Bongiorno Bonilla Bonino Bonneau Bonnet Bonnin Bonolis Bonomo Booden Boogaerts Booker Boone Booth Bora Borah Borde Borges Borghese Borgia Borja Borman Borra Borrani Borrego Borrell Borromeo Borromini Borroni Borrás Borsellino Borsiere Borzomì Bos Bosch Bose Bosio Bosman Bossi Bosurgi Botella Botello Botta Bottaro Botticelli Bottigliero Bou Boucher Bouchet Boucsein Boudewijns Bouhuizen Boulanger Boulay Bourdon Bourgeois Bousquet Bouthoorn Boutin Bouvet Bouvier Bouwhuisen Bova Bowen Bowers Bowman Boyd Boyer Boyle Bradford Bradley Bradshaw Brady Bragadin Bragaglia Brahmbhatt Bramante Brambilla Brancaccio Branch Branciforte Brandon Brands Brandt Brar Braun Bravo Bray Brenna Brennan Bresciani Bresse Bresé Breton Breugelensis Brewer Briand Briccialdi Brichese Bridges Briemer Briere Brievingh Briggs Bright Briones Brisee Briseño Brito Brizee Brock Broeckx Broeders Broek Broekhoven Broeshart Broggini Bronder Brookes Brooks Broschi Brouwer Brown Browne Browning Bru Bruce Bruder Bruggeman Brugman Brugnaro Brumleve Brun Bruneau Brunel Brunelleschi Brunello Brunet Bruno Bruscantini Bruynzeels Bryan Bryant Buch Buchanan Buchholz Buck Buckley Bud Budig Buendía Bueno Buijs Buisson Bull Bullock Bulzoni Bumb Buonauro Burcardo Burch Burgess Burgos Burke Burnett Burns Burrows Burton Buscetta Bush Busoni Busquets Bustamante Bustos Butala Butcher Butler Butselaar Butte Byrd Byrne Báez Bárcena Bähr Bärer Bègue Bétancourt Bökenkamp Börner Caballero Cabanillas Cabañas Cabello Cabeza Cabezas Cabibbo Cabo Caboto Cabrera Cabrero Cabrini Cabán Caccianemico Caccioppoli Cadefau Cadena Cadenas Cadorna Caetani Cafarchia Caffarelli Cagnin Cagnotto Cain Cainero Caironi Cal Calarco Calatayud Calbo Caldeira Caldera Calderon Calderón Caldwell Calgari Calhoun Callahan Callegari Callegaro Calleja Calvet Calvillo Calvo Calzada Camacho Camanni Camargo Camarillo Cameron Camicione Camilleri Camino Camiscione Cammarata Cammel Campanella Campano Campbell Campillo Campise Campo Campos Campoy Camps Camuccini Camus Canales Canali Canals Candelaria Canet Canetta Canevascini Canil Cannizzaro Cannon Cano Canova Cant Cantero Cantimori Cantrell Cantu Cantón Cantú Caparrós Capdevila Capecchi Capone Cappelli Capuana Caraballo Caracciolo Carbajal Carbajo Carballo Carbonell Carbó Cardano Cardenas Cardona Cardoso Carducci Carey Carfagna Carli Carlier Carlos Carlson Carmona Carnera Carnero Carney Carnotte Caro Carocci Caron Carosone Carpaccio Carpenter Carpentier Carpio Carr Carranza Carrasco Carre Carrera Carreras Carrero Carretero Carreño Carreón Carriera Carrillo Carrión Carro Carroll Carson Carsten Carter Cartwright Carullo Caruso Carvajal Carvalho Casadei Casado Casagrande Casal Casale Casaleggio Casalodi Casals Casanova Casanovas Casares Casarin Casas Case Casellati Cases Casey Casillas Casini Caspar Cassarà Cassiano Castaneda Castañeda Castejón Castell Castellanos Castelli Castellitto Castells Castelló Castiglione Castilla Castillo Castioni Castrillo Castro Casárez Catalano Catalá Catalán Catenazzi Cattaneo Cavalcante Cavalcanti Cavanna Cavazos Cazares Cazorla Cañas Cañellas Cañete Cañizares Ceballos Ceci Cedillo Ceja Celentano Cendron Centeno Cepeda Ceravolo Cerdá Cerdán Cerezo Ceri Cerquiglini Cerro Cerutti Cervantes Cervera Cervántez Cesaroni Cesarotti Ceschi Chacko Chacón Chad Chada Chadha Chadwick Chahal Chakrabarti Chakraborty Chamberlain Chambers Chamorro Chan Chana Chand Chanda Chander Chandler Chandra Chandran Chaney Chang Chapa Chaparro Chapman Char Charles Charlton Charon Charpentier Charrier Chartier Chase Chatterjee Chaudhari Chaudhary Chaudhry Chaudhuri Chaudry Chauhan Chauveau Chauvet Chauvin Chavarría Chaves Chavez Chawla Checa Chechi Cheda Cheema Chen Cherian Cherry Cherubini Chevalier Chevallier Chevresson Chhabra Chiappetta Chiaramonte Chico Chiesa Chigi Chindamo Chinnici Chittolini Choi Chokshi Chopra Chotzen Choudhary Choudhry Choudhury Chowdhury Christensen Christian Christoph Chrodtrud Chrétien Chung Church Chávez Ciampi Cianciolo Ciani Cibin Cicala Cichorius Cicilia Cid Cifuentes Cignaroli Cilea Cilibrasi Cimarosa Cimini Cintrón Cipolla Cirino Cisneros Civaschi Claassen Claesdr Claesner Clark Clarke Clavero Clay Clayton Clemente Clements Clerc Cline Clément Coardi Coates Cobb Cobo Cobos Coca Cocci Cochran Cociarelli Codina Coello Coenen Coffey Cohen Colas Cole Coleman Coles Colin Coll Collado Collazo Collet Colletti Collier Collin Collina Collins Collodi Colom Coloma Colomer Colon Columbo Colunga Colón Comar Comas Combi Comboni Combs Comencini Comeriato Comisso Comolli Company Compton Concepción Conde Condoleo Conesa Conley Conner Connolly Connor Conrad Conradi Contarini Conte Conti Contractor Contrafatto Contreras Conway Cook Cooke Coolen Cooley Cooper Copeland Coppola Corbacho Corbo Corcos Cordero Cordier Cordova Coret Cornejo Cornelisse Cornelissen Cornelisz Corominas Corona Coronado Corradi Corral Corrales Correa Correia Correr Corstiaens Cortes Cortese Cortez Cortina Cortés Cosman Cossiga Costa Costalonga Costanzi Coste Costela Cotto Coulon Courtier Courtois Cousin Couturier Covarrubias Cowan Cox Craig Crane Crawford Cremonesi Crespi Crespo Criado Crisafulli Crispi Cristoforetti Crosby Cross Cruz Cuadrado Cuda Cuellar Cuenca Cuervo Cuesta Cueto Cuevas Cugia Cummings Cundari Cunha Cunningham Cuomo Curatoli Curci Curiel Curry Curtis Cusano Cutrufo Cutuli Cuzzocrea Cuéllar Cáceres Cámara Cánovas Cárdenas Câmara Céspedes Córdoba Córdova Cózar Dachgelder Dachgeldt Dachgelt Dada Dalal Dale Dalla Dallapé Dallara Dalmau Dalton Daly Dandolo Dani Daniel Daniels Dar Dara Das Dasgupta Dash Dass Date Datta Daugherty Dave Davenport Davey David Davids Davidson Davies Davila Davis Davison Dawson Day Dayal Daza Dean Decker Deep Dehmel Dekker Delacruz Delahaye Delannoy Delattre Delaunay Deledda Deleon Delgadillo Delgado Delle Dellucci Delmas Delorme Demmendaal Denis Dennenberg Dennis Deo Deol Depero Desai Descamps Deschamps Deshmukh Deshpande Desio Detti Devan Devaux Devi Dewan Dey Dhaliwal Dhar Dhawan Dhillon Dhingra Diallo Dias Diaz Dibiasi Dickerson Dickinson Dickson Didier Diego Diesbergen Dietz Diez Dijkman Dijkstra Dijoux Dillon Din Dippel Dircken Dirksen Dirven Disdero Ditschlerin Divan Dixit Dixon Diéguez Dobes Dobson Doctor Dodd Dodson Doesburg Doglioni Doherty Domingo Dominguez Doménech Domínguez Donaire Donaldson Donarelli Donati Donatoni Donini Donnelly Donoso Donovan Donà Doorhof Doornhem Dora Doria Dorsey Dorsman Doshi Dossetti Dossi Dougherty Douglas Dovara Dowerg Downs Doyle Draaisma Draghi Drake Drewes Dries Driessen Drub Drubin Druso Drysdale Dua Duarte Dube Dubey Dubois Dudley Dueñas Duffy Dufour Dugal Dugar Duhamel Duivenvoorden Duke Dulbecco Dumas Dumont Duncan Dunlap Dunn Duodo Dupont Dupré Dupuis Dupuy Duque Duran Durand Durante Durham Durán Duse Dutt Dutta Duval Dyal Dyer Dávila Díaz Díez Döhn Döring Dörr Dörschner Eaton Eberhardt Ebert Eberth Echevarría Echeverría Eckbauer Eckhardt Eco Edwards Edwin Eelman Eerden Egea Ehlert Eigenwillig Eijkelboom Eimer Einaudi Elberts Elbertse Elizondo Elliott Ellis Ellison Elorza Elsemulder Elsenaar Elías Emanuelli Emmen Emo Endrizzi Engels English Enríquez Erhout Erickson Ernst Errani Errigo Escalante Escalona Escamilla Escobar Escobedo Escolano Escribano Escrivá Escudero Espada Esparza España Español Espejo Espinal Espino Espinosa Espinoza Esposito Esquibel Esquivel Esteban Estes Esteve Estevez Estey Estrada Estévez Etzler Etzold Evans Everde Everett Evers Everts Evrard Ewing Exposito Expósito Fabbri Fabra Fabre Fabregat Fabrizi Faggiani Fagiani Fagotto Faivre Fajardo Falcone Falcó Falcón Falier Fallaci Falloppio Fantini Fantoni Fantozzi Fanucci Faranda Farias Farina Farinelli Farley Farmer Farnese Farrell Farré Farías Fattori Faugno Faulkner Faure Faust Favata Fechant Fechner Federici Federico Feenstra Feijoo Feliciano Feliu Feltzer Ferguson Fermi Fernandes Fernandez Fernández Ferrabosco Ferragamo Ferragni Ferran Ferrand Ferrando Ferrante Ferrara Ferrari Ferraris Ferrata Ferrazzi Ferreira Ferrell Ferrer Ferrera Ferreras Ferrero Ferretti Ferrucci Ferrán Ferrández Ferrándiz Fibonacci Ficino Fiebig Field Fields Fieramosca Fiere Fierro Figueras Figueroa Figuerola Filangieri Filippelli Filippini Filogamo Filzi Finch Finetti Finke Finley Finotto Finzi Fiol Fioravanti Fiorucci Fischer Fischetti Fisher Fittipaldi Fitzgerald Fitzpatrick Flaiano Flantz Fleming Fletcher Fleury Fliegner Flink Flor Flores Florio Flowers Floyd Flynn Flórez Foa Foconi Fogazzaro Fogaça Folch Foletti Foley Folliero Fonseca Font Fontaine Forbes Ford Fornaciari Forster Fortuny Fortuyn Forza Foscari Foster Foucher Fouquet Fournier Fowler Fox Foà Fracci Franceschi Franch Francis Francisco Franco Frank Franke Frankhuizen Franklin Franscini Franzese François Françoise Fraser Frazier Frederick Fredriks Freeman Freitas Fremie French Frerichs Frescobaldi Freshour Freudenberger Frey Friedman Friehus Fritsch Fritz Frost Frutos Fry Frye Frías Fröhlich Fuente Fuentes Fuertes Fuller Furda Fusani Fuseli Fuster Fábregas Förster Gaba Gabaldón Gabba Gabbana Gabrieli Gadda Gade Gaggini Gagliano Gagliardi Gaiatto Gaillard Gaines Gaito Gaitán Gala Galan Galarza Galeati Galenzone Galiano Galiazzo Galijn Galilei Galindo Gallagher Gallardo Gallart Gallego Gallegos Gallet Gallo Galloway Galtarossa Galuppi Galvan Galvani Galvez Galván Galán Gamble Gamboa Gamez Gandhi Ganesan Ganesh Gangemi Ganguly Gaona Gara Garay Garcia Garcés García Garde Gardiner Gardner Garg Gargallo Garibaldi Garibay Garica Garmendia Garner Garnier Garobbio Garozzo Garret Garrett Garrido Garriga Garrison Garrone Garza Garzoni Garzón Gascón Gasperi Gastélum Gates Gatto Gaudin Gauthier Gautier Gay Gaya Gaytán Geerling Geerts Geertsen Gehringer Geisel Geisler Geißler Gelabert Geldens Gellemeyer Gelli Gemen Gemito Geneart Genefaas Gentileschi Gentili Gentilini Gentry George Georges Gera Geraci Gerlach Germain Germano Gerrits Gerritse Gerritsen Gertz Gervais Ghoerle Ghose Ghosh Giacconi Giacometti Giammusso Gianetti Gianinazzi Giannelli Giannetti Giannini Giannone Giannotti Giannuzzi Gianvecchio Gibbons Gibbs Gibert Gibilisco Gibson Gierschner Gieß Gigli Gil Gilabert Gilardoni Gilbert Giles Gill Gilles Gillespie Gillet Gilmore Gimenez Gimeno Giménez Giner Ginese Ginesio Gioberti Giolitti Giorgetti Giovine Giradello Giralt Girard Giraud Girona Girschner Girón Gisbert Giselmeyer Giulietti Giunti Giusti Glass Glasses Glenn Glover Gnatz Gnodde Goda Godard Goddard Goderts Godfrey Godoy Godínez Goedhart Goel Goicoechea Gokhale Gola Golden Goldoni Goldstein Gole Golgi Golino Golla Gollum Gomes Gomez Gomila Gomis Goncalves Gonzaga Gonzales Gonzalez Gonzalo González Gonçalves Good Goodman Goodwin Gopal Gordillo Gordon Gori Gorlitz Gosselin Goswami Gottardi Gotthard Gotti Goudriaan Gough Gould Gour Govarts Govoni Goyal Gozzano Gozzi Goñi Gracia Gradenigo Graf Graham Gramsci Granado Granados Granatelli Grande Grant Gras Grassi Grasso Grau Graves Gravina Gray Greco Green Greene Greenwood Greer Greggio Gregori Gregorio Gregory Greij Gremese Grenier Grewal Griego Grifeo Griffin Griffith Griffiths Grijalva Grimani Grimes Grisoni Gritti Groen Groenendaal Groenestein Grondel Grondin Groote Gros Gross Grossi Grover Gruijl Grégoire Gröttner Guajardo Gual Gualandi Gualtieri Guarana Guarato Guardado Guardia Guardiola Guariento Guarneri Gucci Gude Guerra Guerrero Guevara Guglielmi Guha Guibert Guicciardini Guichard Guidone Guidotti Guijarro Guilbert Guillaume Guillen Guillet Guillon Guillot Guillou Guillén Guinizzelli Guit Guitart Gulati Gullotta Gulotta Gumprich Gunpf Gupta Gurule Gussoni Gute Gutierrez Gutiérrez Gutknecht Guyon Guyot Guzman Guzmán Guérin Gálvez Gámez Gárate Gérard Gómez Haack Haas Haase Haengreve Haering Hagendoorn Hahn Hak Hakker Halder Hale Haley Hall Hamann Hamel Hamilton Hammond Hamon Hampton Hancock Handa Hande Haneberg Hanegraaff Haney Hanna Hans Hansen Hanson Hardin Harding Hardy Hargreaves Hari Haring Harloff Harmon Haro Harper Harrell Harrington Harris Harrison Hart Hartley Hartman Hartmann Hartung Harvey Haselaar Hatfield Hauffer Hawkins Hayden Hayer Hayes Haynes Hayre Hays Hayward Hazenveld Heath Hebert Hecker Heere Heerkens Heerschop Hegde Hehl Heidrich Heijman Heijmans Heijmen Hein Heinrich Heinrichs Heintze Heinz Hekker Hellevoort Hellwig Helmerhorst Henck Henderson Hendricks Hendriks Hendrikse Hendrix Henk Henry Henríquez Henschel Hensley Henson Hentschel Heras Herbert Heredia Hering Herman Hermann Hermans Hermighausen Hernandes Hernandez Hernando Hernádez Hernández Herranz Herrera Herrero Herring Herrmann Hertrampf Hervia Hervás Hervé Heser Hess Hesse Hester Hethur Hettner Heuser Hewitt Hexspoor Heydrich Heymans Heyne Heß Hickman Hicks Hidalgo Hierro Higgins Higueras Hill Hiller Hilton Hines Hinojosa Hinton Hoarau Hoareau Hobbs Hodge Hodges Hodgson Hoedemakers Hoeks Hoekstra Hoelen Hoes Hoffman Hoffmann Hofman Hofmann Hogan Holden Holder Holguín Holland Hollander Holloway Holmes Holsten Holt Holthuis Holzapfel Hondeveld Honing Hood Hoogers Hooper Hoover Hope Hopkins Hoppenbrouwer Hora Horn Horne Hornich Hornig Horrocks Horton Houdijk Houghton House Houston Howard Howarth Howe Howell Howells Hoyos Hoz Huang Hubbard Huber Hubert Huberts Hudson Huel Huerta Huertas Huet Huff Huffman Hughes Huguet Huhn Huijben Huijbrechts Huijs Huijzing Huisman Hull Huls Hulshouts Hulskes Hulst Humbert Humphrey Humphreys Humphries Hunt Hunter Hurley Hurst Hurtado Hussain Hutchinson Huurdeman Huynh Hyde Hänel Häring Höfig Hölzenbecher Höning Hörle Hövel Hübel Iacobucci Iacovelli Iadanza Iannelli Iannotti Iannucci Iannuzzi Ibarra Ibañez Iborra Ibáñez Iglesia Iglesias Imbert Impastato Infante Infantino Ingram Iniesta Innocenti Interiano Interminei Interminelli Inzaghi Ioppi Iqbal Iriarte Irizarry Irwin Isern Issac Iyengar Iyer Izaguirre Izquierdo Iñiguez Jaceps Jackson Jacob Jacobi Jacobs Jacobson Jacques Jacquet Jacquot Jacuzzi Jaggi Jaime Jaimes Jain James Jani Jans Jansdr Janse Jansen Jansse Janssen Janssens Jara Jaramillo Jarvis Jasso Jaume Jayaraman Jaén Jdotte Jean Jefferson Jeggij Jekel Jenkins Jennings Jensen Jerez Jerusalem Jessel Jesus Jha Jhaveri Jilani Jimenez Jiménez Jimínez Jochems Jockel Johal Johann John Johns Johnson Johnston Joly Jones Jonker Jonkman Joosten Jopich Jordan Jordá Jordán Jorlink Jorrisen Joseph Joshi Joubert Jourdan Jove Jover Jovinelli Joyce Juan Juarez Julien Juliá Julián Junck Juncken Jungfer Junitz Junk Junken Jurado Jurrijens Juvara Juárez Jáquez Jáuregui Jähn Jäkel Jäntsch Jódar Jüttner Kabus Kadakia Kade Kaiser Kakar Kala Kale Kalita Kalla Kallen Kallert Kalman Kambs Kamdar Kamp Kamper Kanda Kane Kannan Kant Kapadia Kapoor Kapur Kar Kara Karan Karels Karge Kari Karnik Karpe Karz Kas Kashyap Kata Kathagen Kaufman Kaul Kaur Kay Keer Keijser Keijzer Keith Keller Kelley Kelly Keltenie Kemp Kennedy Kensy Kent Kerkhof Kerr Ketel Ketting Keudel Key Khalsa Khan Khanna Khare Khatri Khosla Khurana Kibe Kidd Killer Kim King Kirby Kirk Kirpenstein Kisman Kitzmann Klapp Kleibrink Kleijse Klein Klemm Klemt Klerks Kleybrink Kline Klingelhöfer Kloppert Klotz Knapp Knappe Knight Knoers Knowles Knox Knuf Kobelt Koch Koeman Kof Kohl Kohli Kok Kolen Kolster Konda Koning Konings Koret Korpal Korsman Korstman Kort Kortman Koshy Kosten Koster Kostolzin Kota Kothari Krabbe Kramer Kranz Kraus Krause Kraushaar Krebs Krein Kremer Kreusel Kriens Krish Krishna Krishnamurthy Krishnan Kroker Kronenberg Krueger Kruns Kruschwitz Kuhl Kuijpers Kuilenburg Kuiper Kuipers Kuit Kulkarni Kumar Kumer Kunda Kunen Kurian Kuruvilla Kusch Kwaadland Käster Köhler Köster Kühnert Labado Labbé Laboy Lachmann Lacombe Lacroix Lad Ladeck Laffray Lafleur Lagarde Lage Lagerweij Lago Laguna Laine Lal Lala Lall Lalla Lam Lamas Lamb Lambers Lambert Lamborghini Lambregt Lamore Lamotte Lamy Lancisi Landa Landry Lane Lanfranchi Lang Lange Langern Langevoort Langlois Lanka Lankle Lansink Laporte Lara Laroche Larrañaga Larrea Larsen Larson Lasa Lastra Lata Lathrope Latier Lattuada Launay Laureano Laurent Law Lawrence Lawson Leach Leal Leblanc Lebon Lebreton Lebrun Lebrón Leclerc Leclercq Lecomte Leconte Lecoq Ledesma Ledoux Leduc Lee Leene Lees Lefebvre Lefort Lefèvre Legendre Legnante Legrand Legros Leguit Lehmann Leiva Lejeune Leleu Lelijveld Lelièvre Lemaire Lemaître Lemmens Lemoine Lemonnier Lemus Lenoir Lensen Leon Leonard Leonardi Leoncavallo Leone Leonetti Leopardi Lercari Lerma Lerner Leroux Leroy Lesage Lester Letellier Lether Letta Lettiere Levesque Levine Levy Lewis Leyva Leão León Liebelt Lieshout Ligorio Ligtvoet Liguori Lijn Lillo Lima Limón Lin Linares Lind Lindau Lindner Lindsey Linke Linschoten Lippomano Lips Lira Littizzetto Little Liu Liverotti Livingston Llabrés Lladó Llamas Llano Llanos Lledó Llobet Llopis Llorens Llorente Lloret Lloyd Lluch Lobato Lobo Loep Loera Logan Loiseau Loke Lollobrigida Lombard Lombardi Lombardo Lombroso Lomeli Lommert Lonen Long Longhena Longoria Loos Lopes Lopez Lopresti Lorch Lord Loreal Loredan Lorenzo Lorreijn Losa Losada Losekann Louis Louws Lovato Love Lowe Lowery Loya Loyal Lozada Lozano Luboch Lucarelli Lucas Lucchesi Lucciano Lucena Lucero Luciani Lucio Ludovisi Luevano Lugo Luján Lumbreras Luna Lupo Luque Luria Lussu Luster Luthra Lutterveld Lutz Luxardo Luz Luzi Luís Lynch Lynn Lyons Léger Lévy Lévêque López Löchel Löffler Löwer Lübs Maas Maaswinkel Maccanelli Macdonald Mace Macedo Machado Macias Mack Macías Madan Madden Maddox Madera Maderna Maderno Madrid Madrigal Maestas Maestre Maffei Magar Magaña Maggioli Maglio Magnani Magrassi Mahajan Mahal Maharaj Mahe Mahieu Mahmood Mahoney Maillard Maillet Maillot Majewski Majorana Majumdar Malacarne Malaparte Malatesta Malave Maldonado Malenchini Malhotra Malipiero Mall Mallet Mallick Mallien Malo Malone Malpighi Mammen Manacorda Mancebo Mancini Mand Manda Mandal Mander Mane Mangal Mangat Mangel Mangold Mani Manjón Mann Mannan Manne Manning Mannoia Manolesso Manrique Mans Manso Mansveld Mansvelt Mantegazza Mantegna Manuel Manunta Manzanares Manzano Manzoni Marangoni Marazzi Marcacci Marceron Marchal Marchand Marco Marconi Marcos Marenzio Mares Margraf Marie Marin Marinetti Marini Marino Marion Mariscal Mariño Marks Marques Marquez Marqués Marrero Marrone Marroquín Marsden Marsh Marshall Marsili Martel Martens Marti Martin Martineau Martinelli Martinez Martins Martorell Martucci Marty Martí Martín Martínez Mary Marzorati Maréchal Marí Marín Mas Mascagni Mascareñas Mascaró Mascheroni Mason Maspero Massa Masse Massey Masson Mastandrea Master Mastroianni Mata Matas Mate Mateo Mateos Mater Mateu Mathews Mathieu Mathis Mathol Mathurin Matos Mattarella Matteotti Matthews Matthäi Matías Maurice Maury Maxwell May Maya Mayer Maynard Mayo Mayol Mayoral Mayorga Mays Maza Mazzacurati Mazzanti Mazzeo Mazzi Mazzini Mazzocchi McCarthy McDonald McKenzie McLean Mcbride Mccall Mccann Mccarthy Mccarty Mcclain Mcclure Mcconnell Mccormick Mccoy Mccullough Mcdaniel Mcdonald Mcdowell Mcfarland Mcgee Mcgrath Mcguire Mcintosh Mcintyre Mckay Mckee Mckenzie Mckinney Mcknight Mclaughlin Mclean Mcmahon Mcmillan Mcneil Mcpherson Meadows Medici Medina Medrano Meeres Meeusen Meijer Meis Meister Mejia Mejía Melendez Melero Melet Melgar Mellor Melo Melton Meléndez Memon Mena Menard Menchaca Mende Mendes Mendez Mendizábal Mendonça Mendoza Mendès Menendez Mengolo Mennea Menon Mens Mentzel Menéndez Meraz Mercadante Mercader Mercado Mercalli Mercantini Mercati Mercer Merchant Mercier Mercks Merckx Merino Merisi Merkx Merle Merritt Mesa Metcalfe Metella Metz Meucci Meunier Meyer Meyers Meza Mezzetta Miah Micca Michael Michaud Michel Michelangeli Micheletti Michiels Michielsen Middelkoop Middleton Mielcarek Mies Migliaccio Miguel Mijsberg Milanesi Miles Milla Miller Millet Mills Millán Miltenburg Mimun Miner Minhas Miniati Mir Miralles Miramontes Miranda Mireles Miró Mishra Misicher Misra Missoni Mistry Mital Mitchell Mitra Mitschke Mittal Mitter Moccia Mocenigo Modi Modiano Modigliani Modugno Mody Moenen Moensendijk Moet Mogherini Mohan Mohanty Mohaupt Mojica Mol Molegraaf Molen Molenaar Moles Molesini Molina Moliner Molins Moll Momberg Monaco Mondadori Mondaini Mondragón Monduzzi Moneta Monicelli Monnier Monreal Monroe Monroy Montalbán Montalcini Montalti Montalvo Montanari Montanariello Montanelli Montaña Montañez Montaño Monte Montecchi Monteiro Montemayor Montenegro Montero Montes Montesano Montesinos Montessori Monteverdi Montez Montgomery Monti Montoya Montserrat Moody Moon Mooney Moore Mora Morabito Moraes Moraleda Morales Moran Morandi Morandini Morante Morar Morata Morcillo More Moreau Moreira Morel Morell Morellato Moreno Morera Moresi Moretti Morgagni Morgan Morillo Morin Morlacchi Morley Morosini Morpurgo Morricone Morris Morrison Morrocco Morrow Morse Mortati Morton Morucci Morvan Morán Moschino Mosemann Moses Mosley Mosquera Moss Mota Moulin Moura Moya Moyer Mozart Mudden Mude Mueller Muijs Mukherjee Mukhopadhyay Mulder Mulders Mulet Mullen Muller Mullins Munari Munguía Muni Munoz Munshi Mur Muratori Murcia Murialdo Murillo Muro Murphy Murray Murri Murthy Murty Musatti Muti Mutti Muñiz Muñoz Myers Mármol Márquez Mälzer Méndez Mínguez Möchlichen Múgica Múñiz Mühle Mülichen Müller Naccari Nadal Nadi Nadig Nadkarni Nagar Nagarajan Nagi Nagy Naidu Naik Nair Nanda Napolitano Narain Narang Naranjo Narasimhan Narayan Narayanan Narula Narváez Nascimento Naser Nash Natarajan Nath Natt Natta Nava Navarrete Navarria Navarro Navas Navone Nayak Nayar Naylor Nazareth Nazario Neal Nebot Necci Nedermeijer Negrete Negrón Neira Nek Nelson Nerger Nette Neureuther Neuschäfer Neuteboom Neuzerling Nevado Neveu Nevárez Newman Newton Nguyen Nibali Nicholls Nichols Nicholson Nicolas Nicolau Nicoletti Nicolini Nicolucci Nicolás Nielsen Niemeier Niermann Nieto Nieuwstraten Nieves Nievo Nigam Niggli Nihoe Nijman Niscoromni Nitti Nitto Nixon Niño Noack Noble Nogueira Noguera Nogués Nohlmans Nolan Nolcini Nollee Nonis Noordijk Norbiato Nordio Nori Noriega Norman Normand Norris North Norton Nosiglia Notarbartolo Novaes Novais Novak Novaro Novoa Noël Nugnes Nunes Nunez Nuñez Nájera Núñez Oak Obrien Ocampo Ocasio Ocaña Ochoa Oconnell Oconnor Oda Oderwald Odescalchi Odom Odonnell Oemencs Oennen Oestrovsky Offredi Ojeda Oliboni Oliva Olivares Olivas Oliveira Oliver Olivera Oliveras Olivetti Olivier Olivo Olivárez Olivé Oller Ollivier Olmedo Olmo Olmos Olsen Olson Olthof Olvera Olykan Omma Oneal Oneill Onio Onisto Ontiveros Oommen Ooms Oosterhek Oosterhout Oostveen Opizzi Opmans Oquendo Ordóñez Orellana Orengo Orlando Ornelas Orosco Orozco Orr Orsini Orta Ortega Ortese Ortiz Ortmann Ortolani Ortuño Osborn Osborne Oscuro Osorio Ossani Ossola Osterhoudt Ostinelli Osuna Otero Otte Ottino Otto Ouwel Ouwerkerk Ovadia Overdijk Overeem Oversteeg Owen Owens Oza Ozuna Pablo Pabón Pace Pacelli Pacetti Pacheco Pacillo Pacomio Padilla Padmanabhan Padovano Padrón Paffrath Paganini Page Pages Pagliaro Pagnotto Pagès Pai Paillet Pal Palacio Palacios Palan Palau Palazzo Pall Palla Palladio Pallarès Palma Palman Palmer Palmisano Palomar Palomares Palombi Palomino Palomo Paltrinieri Palumbo Panatta Panchal Pandey Pandit Pandya Paniagua Panicucci Pant Pantoja Panzera Paoletti Paolini Paolucci Papafava Papetti Pardo Paredes Pareja Parejo Parekh Parent Pareto Parikh Parini Paris Parisi Park Parker Parkes Parkin Parkinson Parks Parmar Parmer Parmitano Parpinel Parra Parri Parrish Parry Parsa Parsons Partida Paruta Pascal Pascarella Pascual Pasman Pasolini Pasqua Pasquier Passalacqua Passchiers Pastine Pastoors Pastor Patberg Patel Pathak Patil Patiño Patla Patrick Patterson Patton Pau Paul Pausini Pauwels Pavanello Pavarotti Pavone Pavón Payet Payne Paz Pazos Peacock Peano Pearce Pearson Pechel Peck Pederiva Pedersoli Pedraza Pedrazzini Pedrero Pedro Pedroni Pedrosa Pedroza Peeters Peinado Peiró Peixoto Pelayo Pellegrini Pelletier Pelli Pellicer Pellico Peltier Peláez Pena Pennetta Pennington Pepe Pera Peral Perales Peralta Peranda Perck Perea Pereira Perelló Perera Peres Perez Pergande Pergolesi Peri Perini Perkins Peron Peronne Perozzo Perret Perrier Perrin Perrono Perrot Perry Persico Persijn Pertile Pertini Peruzzi Peters Peterse Petersen Peterson Petit Petitjean Petralli Petrassi Petrocelli Petrucci Petrucelli Petruzzi Petty Peukert Pezzali Peña Peñalver Peñas Pham Phelps Philippe Phillips Phillipsen Piacentini Piane Piazzi Picard Piccinni Piccio Pichardo Pichon Pickering Pieper Pierce Pierre Pierson Pieters Pietrangeli Pigafetta Pignatti Pillai Pillay Pimenta Pina Pinamonte Pincherle Pineau Pineda Pinedo Pingle Pinilla Pininfarina Pino Pinto Pintor Piovani Piquer Pirandello Pirelli Pires Pisacane Pisani Pisano Pisaroni Pison Pistoletto Pittman Pitts Pizarro Pizzamano Pizzetti Pizziol Pizzo Piña Piñeiro Piñol Pla Plana Planas Plath Platini Plaza Poerio Pohl Poirier Pol Polanco Polani Polesel Polizzi Pollard Polo Pomares Pombo Pometta Ponce Poncelet Ponci Pons Pont Pontecorvo Ponti Poole Pope Porcel Porcellato Porras Porta Porter Portero Portillo Porto Porzio Posada Post Postma Potier Potter Potters Pottier Potts Pou Poulain Powell Power Powers Poza Pozo Pozuelo Pozzecco Prabhakar Prabhu Prada Pradhan Prado Praga Prakash Prasad Prashad Prat Pratesi Prati Prats Pratt Preciado Preiß Preston Price Priego Prieto Prince Prins Prinsen Pritchard Priuli Procacci Proctor Prodi Proietti Pruitt Pruschke Pruvost Prévost Pucci Puccini Puente Puerta Puga Pugh Pugliese Puglisi Puig Pujadas Pujol Pulci Pulido Puri Purohit Putz Páez Pärtzelt Pérez Pölitz Quasimodo Querini Quero Querol Quesada Quevedo Quezada Quinn Quintana Quintanilla Quintero Quiroga Quiroz Quirós Quiñones Quiñónez Rackham Rademaker Radhakrishnan Radisch Rael Raghavan Rahman Rai Raimondi Raj Raja Rajagopal Rajagopalan Rajan Raju Ram Rama Ramachandran Ramaker Ramakrishnan Raman Ramanathan Ramaswamy Ramazzotti Ramesh Ramirez Ramis Ramos Ramsey Ramírez Ramón Rana Randall Randazzo Randhawa Randolph Ranganathan Rangel Rao Rapisardi Rascón Rasmussen Rastelli Rastogi Ratta Rattan Ratti Rau Raurica Ravaglioli Raval Ravel Ravi Ray Raya Raymond Raynaud Razo Read Real Rebollo Recer Recers Recio Reddy Redi Redondo Reed Rees Reese Reeves Regalado Rege Regge Regnier Reguera Rehorst Reichmann Reid Reig Reijers Reilly Reimes Reina Reinhardt Reising Rek Remmers Renard Renaud Renault Rendón Renier Renner Rensi Rentería Renzi Requena Respighi Reséndez Reuter Revilla Rey Reyes Reyna Reynaud Reynolds Reynoso Rezende Rhodes Riba Ribas Ribeiro Ribera Ribes Ricart Riccardi Riccati Ricci Ricciardi Rice Rich Richard Richards Richardson Richmond Rico Ricolfi Ridder Riddle Riehl Riem Rienzo Riera Rietveld Riggs Righi Rijcken Rijks Rijn Rijntjes Riley Rinaldi Rincón Ring Riojas Rios Riou Ripoll Rippey Riquelme Risma Rismondo Ritacca Ritter Rius Rivas Rivera Rivero Rivers Rivière Rizzo Rizzoli Roach Robbins Roberson Robert Roberts Robertson Robin Robinson Robledo Robles Robson Roca Rocamora Rocca Roccabonella Rocha Roche Rocher Roda Rodarte Rodgers Rodrigo Rodrigues Rodriguez Rodrígez Rodríguez Rodríquez Roero Roessink Roger Rogers Rogge Rogner Rohleder Roht Roig Rojas Rojo Roldan Roldán Rolland Rollins Rolón Roma Romagnoli Roman Romano Romero Romeu Romijn Romiti Romo Román Roncalli Roodesteijn Room Roose Roosenboom Ropero Roque Ros Rosa Rosado Rosales Rosario Rosas Rose Rosell Roselló Rosemann Rosenow Rosiello Roskoth Rosmini Ross Rosselli Rossellini Rosselló Rossetti Rossi Rossini Roth Rotteveel Roukes Roura Rousseau Roussel Rousselet Rousset Rout Rouwenhorst Rouwhorst Roux Rovira Rowe Rowland Rowley Roy Roybal Royer Royo Rozas Ruano Rubben Rubbia Ruberto Rubio Rudolph Rueda Ruelas Ruffini Ruggeri Ruggieri Ruijs Ruiz Ruppersberger Ruppert Rush Russell Russo Rust Rusticucci Rutten Ryan Rädel Rémy Río Ríos Ródenas Röhrdanz Röhricht Römer Rörricht Saavedra Sabater Sabatini Sabbatini Sabharwal Sachar Sachdev Sachdeva Sacristán Saez Saffi Sagar Sager Sagese Sagnelli Sagredo Saha Sahni Sahota Saini Sainz Saiz Sala Salamanca Salandra Salas Salata Salazar Salcedo Salcido Saldaña Saldivar Sales Salet Salgado Salgari Salieri Salinas Salmerón Salmon Salom Salvador Salvemini Salvi Salvini Salvo Salvà Salz Sam Sama Samaniego Samele Sami Sampaio Sampath Samper Sampson Samra Samson Sanabria Sanches Sanchez Sancho Sandal Sanders Sanderson Sandhu Sandi Sandoval Sane Sanford Sangha Sanghvi Sanguineti Sani Sanjuan Sankar Sankaran Sanmartín Sanmiguel Sans Sansoni Sant Santacruz Santamaria Santamaría Santana Santi Santiago Santillán Santorio Santoro Santos Sanudo Sanz Sarabia Saraceno Saracino Saraf Saragat Saran Sarin Sarkar Sarma Sarmiento Sarna Sarneel Sarraf Sas Sastre Sastry Sathe Satriani Satta Sauceda Saucedo Sauer Sauli Saunders Saura Sauro Sauvage Savage Savant Savorgnan Sawhney Sawyer Saxena Saxo Sbarbaro Scaduto Scalera Scalfaro Scamarcio Scandone Scaramucci Scardino Scarfoglio Scarlatti Scarpa Scarpetta Scarponi Schaaf Schacht Schaefer Schagen Schakelaar Scharroo Schatteleijn Scheel Scheer Scheffers Scheibe Schellekens Schelvis Schenk Schenkel Scherms Scheuermann Schiaparelli Schiavo Schiavone Schicchi Schiffer Schilt Schinke Schipper Schleich Schlosser Schmidt Schmidtke Schmiedecke Schmiedt Schmitt Schneider Schofield Schokman Scholl Scholten Scholtz Scholz Schomber Schotte Schottin Schouten Schrant Schrik Schroeder Schroeff Schuchhardt Schulten Schultz Schulz Schuster Schuurmans Schuylenborch Schwartsbach Schwartz Schweitzer Schwital Schäfer Schönland Schüler Scialpi Scott Scotti Scotto Scuylenborchs Sebastián Seco Sedano Seddio Segarra Segebahn Segerszoen Segni Segovia Segrè Seguin Segura Seguí Sehgal Seidel Seifert Seip Sekhon Sellers Sem Semitecolo Sen Sengupta Sepúlveda Serao Serlupi Sermonti Serna Serra Serraglio Serrano Serrato Seshadri Sestig Seth Sethi Setty Sevilla Sevillano Sexton Sforza Sgalambro Sgarbi Sha Shaffer Shah Shan Shankar Shanker Shannon Sharaf Sharma Sharp Sharpe Shaw Shea Shelton Shenoy Shepard Shepherd Sheppard Shere Sherman Sheth Shetty Shields Short Shroff Shukla Shupe Sibal Sibilia Sidhu Siering Sierra Siffredi Silva Silveira Silvestri Simeoni Simmons Simon Simonis Simons Simpson Sims Simó Sinclair Singh Singhal Singleton Sinha Sinisi Siqueira Sire Sismondi Sisneros Sitters Skinner Slaetsdochter Slagmolen Slater Slingerland Sloan Small Smart Smeets Smirnoff Smit Smith Smits Snow Snyder Sobrero Sobrino Soderini Sodhi Soffici Sokolov Sola Solana Solanki Solano Solari Soler Solera Solimena Solis Soliz Sollima Solomon Solorio Solorzano Solsona Solé Solís Som Soman Sommaruga Somoza Soni Sonnino Sontag Sood Soos Soprano Soranzo Sordi Sorgatz Soria Soriano Sorrentino Sosa Sotelo Soto Sousa Souza Spaan Spadafora Spallanzani Spanevello Spanhaak Sparks Spears Speer Speijer Spence Spencer Speri Spier Spies Spieß Spiker Spinelli Spinola Spreeuw Sprong Spruit Spruyt Squarcione Sraffa Sridhar Srinivas Srinivasan Srivastava Stadelmann Stafford Staglieno Stahr Stamrood Stange Stanley Stanton Stark Staude Steckel Steele Steenbakkers Steenbeek Stefanelli Stein Steinberg Steinmeiern Stephens Stephenson Sterkman Stettyn Steuer Stevens Stevenson Stewart Stey Stichter Stiebitz Stiffel Stinis Stoffel Stoffelsz Stokes Stoll Stolze Stone Stook Stoppani Storey Storladi Stout Stradivari Strangio Strickland Striebitz Strijker Strik Stroh Strong Stuart Stucchi Stuivenberg Stumpf Suarez Subramaniam Subramanian Suijker Sule Sullivan Summers Sundaram Sunder Sur Sura Sureda Suresh Suri Surian Sutton Suárez Swaminathan Swamy Swanson Sweeney Swift Sykes Symons Sáenz Sáez Sánchez Säuberlich Söding Sölzer Süßebier Taboada Tacchini Taccola Tafoya Tafuri Tagliafierro Tailor Tak Takkelenburg Talavera Talbot Taliani Taliercio Talwar Tamarit Tamayo Tamborini Tamburello Tamburi Tamburini Tamez Tammerijn Tamsma Tandon Taneja Tanguy Tank Tanner Tanzini Tapia Tara Tarantini Tarantino Tarchetti Tartaglia Tartini Tasca Tasso Tassoni Tata Tate Taylor Tebaldi Techer Tedesco Teixeira Tejada Tejeda Tejedor Tejera Tejero Telesio Tella Tello Tena Tencalla Tenorio Terragni Terrazas Terrell Terry Terrón Teruel Terán Tessier Teunissen Texier Textor Thaker Thakkar Thakur Thaman Thanel Thatcher Thibault Thierry Thies Thomas Thompson Thomson Thornton Thorpe Thout Tielemans Tiepolo Tijerina Tillmanno Timmerman Timmermans Tins Tintzmann Tirabassi Tirado Tirie Tiwari Tlustek Todd Togliatti Tognazzi Toldo Toledo Tolentino Tolosa Tomas Tomaselli Tomasetti Tomasini Tomei Tomlinson Tommaseo Tomás Tomé Toninelli Tonisto Toor Torlonia Tormo Tornatore Toro Torralba Torre Torrecilla Torrens Torrent Torrents Torres Torricelli Torrijos Toscani Toscanini Toselli Tosi Toso Tosto Totino Totwiller Toussaint Tovar Townsend Tozzi Tozzo Traetta Tran Traore Trapanese Trapani Trapp Travaglia Travaglio Traversa Travia Travis Trebbi Treccani Trejo Tremonti Trentin Trentini Tresoldi Treves Trevino Trevisan Trevisani Treviño Trezzini Trillini Trillo Trincavelli Tripathi Trivedi Trobbiani Troisi Trombetta Trommler Tron Tropea Trotta Trub Trubin Trujillo Trupiano Trupp Trussardi Tröst Trüb Tschentscher Tucker Tudela Tuithof Tur Turati Turchetta Turchi Turci Turnbull Turner Turpin Turrini Tutino Tuzzolino Tyler Täsche Téllez Tórrez Ubaldi Udinese Udinesi Ugarte Ughi Uittenbosch Ulibarri Ullmann Ulloa Ullrich Ulrich Underwood Ungaretti Upadhyay Uphaus Uphuis Uphus Uppal Urbina Ureña Uriarte Uribe Urrutia Uría Urías Vaca Vaessen Vaidya Vaillant Vala Valadez Valbuena Valcárcel Valderrama Valdez Valdivia Valdés Valencia Valenciano Valentin Valentine Valentino Valentín Valenzuela Valera Valero Valette Valguarnera Valier Vall Valladares Valle Vallejo Vallenduuk Valles Vallet Valls Vallée Vallés Valmarana Valverde Vance Vandenbergh Vanegas Vang Vanvitelli Vaquero Vara Varano Varela Vargas Varghese Varkey Varma Varty Varughese Vasa Vasari Vasconcelos Vasquez Vasseur Vastenhouw Vattimo Vaughan Vaughn Vazquez Vecellio Vecoli Veenendaal Veenstra Vega Vegt Vela Velasco Velasquez Velazquez Velderman Velez Veltman Veltroni Velásquez Velázquez Vendetti Venditti Vendrell Venegas Veneziano Venier Venkataraman Venkatesh Vento Venturi Vera Verbeeck Verbeek Verboom Verbruggen Vercelloni Verda Verdejo Verdi Verdier Verdone Verdugo Verduzco Verdú Verga Vergara Vergassola Vergeer Vergerio Verhaar Verhagen Verharen Verheij Verheuvel Verhoeven Verkade Verma Vermeulen Verri Versace Verschuere Verschut Versluijs Vertoor Vertooren Vervoort Verwoert Vespa Vespucci Vezzali Vial Viana Vianello Vicens Vicente Vidal Vidoni Vieira Viera Vierdag Vig Vigil Vigliotti Vignon Vigorelli Vila Vilalta Vilanova Vilaplana Vilar Villa Villadicani Villagómez Villalba Villalobos Villalonga Villalpando Villanueva Villar Villareal Villarosa Villarreal Villaseñor Villaverde Villegas Villena Vincent Vink Viola Virgilio Virk Visconti Visintini Vismara Visser Viswanathan Vittadello Vitturi Vivaldi Vives Viviani Vizcaíno Viña Viñas Vogt Vohra Voisin Volcke Vollbrecht Volta Volterra Voortman Vora Vos Vrancken Vyas Vásquez Vázquez Vélez Véliz Waardeloo Wable Wade Wadhwa Wagenknecht Wagenvoort Wagle Wagner Wali Walia Walker Wall Walla Wallace Waller Wallis Walls Walsh Walsteijn Walter Walters Walton Wang Ward Ware Warmer Warner Warren Warrior Washington Wason Waters Watkins Watson Watts Weaver Webb Weber Webster Weeks Weeldenburg Weerdenburg Weihmann Weijland Weijters Weimer Weinhage Weinhold Weiss Weitzel Weiß Welch Welf Weller Wells Wende Wendt Wensen Werdes Wernecke Werner Wesack West Westerbeek Westerburg Westermann Weston Wever Weyland Weylant Wheeler Whitaker White Whitehead Whitehouse Whitney Whittaker Wiek Wieloch Wiggins Wigman Wijland Wilcken Wilcox Wildschut Wiley Wilkerson Wilkins Wilkinson Willems Willemsen Williams Williamson Willis Wilmont Wilms Wilmsen Wilson Winkler Winnrich Winter Winters Wipstrik Wirth Wise Wohlgemut Wolf Wolfe Wolffel Wolfsdr Wolfswinkel Wolters Wolzak Wong Wood Woodard Woods Woodward Wooning Woudenberg Wouters Woutersz Wright Wulf Wulff Wunderink Wutke Wyatt Wähner Yadav Yang Yates Ybarra Yoder Yogi Yohannan York Young Yuste Yáñez Zaal Zabala Zabaleta Zabarella Zaccagnini Zaccardo Zacchia Zacco Zacharia Zachariah Zaguri Zahn Zambrano Zamengo Zamora Zamorani Zamorano Zampa Zamudio Zanazzo Zanichelli Zanzi Zapata Zaragoza Zarate Zarlino Zavala Zayas Zecchini Zedillo Zeemans Zeffirelli Zelaya Zeldenrust Zepeda Zetticci Zevenboom Zhang Ziani Zichichi Ziegert Zijlemans Zijlmans Zimmer Zimmerman Zirme Zito Zobel Zola Zoppetti Zoppetto Zorbach Zorrilla Zuidweg Zuijdveld Zuniga Zurita Zwart Zwijsen Zänker Zúñiga Águila Álamo Álvarez Álvaro Ángel Ávalos Ávila Étienne'.split(' '));
const COMMON_WORDS = new Set('a ability able about above absolute absolutely abuse academic academy accept accepted access accident according account accounts accurate achieve across act acting action actions active activities activity actor acts actual actually ad add added adding addition additional address administration admit adopted adult adults advance advanced advantage advertising advice affairs affect affected afford afraid africa african after afternoon again against age aged agencies agency agent agents ages ago agree agreed agreement ah ahead aid aim air aircraft airport al album alcohol alive all allow allowed allowing allows almost alone along already also alternative although always am amazing amazon america american americans among amount an analysis ancient and angeles angry animal animals anniversary announced annual another answer answers anti any anybody anymore anyone anything anyway anywhere apart apartment app apparently appeal appear appearance appeared appears apple application applications applied apply appointed appreciate approach appropriate approval approved approximately april are area areas argument arm armed arms army around arrest arrested arrived art article articles artist artists as asia asian aside ask asked asking aspects ass assembly assets assistance assistant associated association assume at attached attack attacked attacks attempt attempts attend attention attitude attorney attractive audience august australia australian author authorities authority automatically available average avoid award awards aware away awesome b baby back background bad bag balance balls ban band bank bar base baseball based basic basically basis basketball bathroom battery battle bay bbc be beach bear beat beautiful beauty became because become becomes becoming bed been before began begin beginning begins behavior behind being believe believed below benefit benefits besides best bet better between beyond bible big bigger biggest bike bill billion bills birds birth birthday bit bitch black blame blind block blog blood blow blue board boat bob bodies body bomb book books border born boss boston both bottle bottom bought bowl box boy boyfriend boys brain brand brazil bread break breakfast breaking breath bridge brief brilliant bring bringing brings britain british broad broke broken brother brothers brought budget build building buildings built bunch burn burning bus business businesses busy but button buy buying by c ca cable cake california call called calling calls calm came camera camp campaign campus can canada canadian cancer candidate candidates cannot cap capable capacity capital captain car carbon card cards care career careful carolina carried carry carrying cars case cash cast cat catch category catholic caught cause caused causes causing cell cells cent center central centre century certain certainly chain chair chairman challenge champion champions championship chance chances change changed changes changing channel chapter character characters charge charged charges chat cheap check checked cheese chemical chest chicago chicken chief child childhood children china chinese choice choose chose chosen christ christmas church circle circumstances cities citizens city civil claim claimed claims class classes classic clean clear clearly click client climate clinical close closed closely closer clothes club clubs co coach coast code coffee cold collected collection college color combat combination combined come comedy comes comfortable coming command commander comment comments commercial commission committed committee common communication communications communities community companies company compared comparison competition competitive complete completed completely complex computer concept concern concerned concerns concert condition conditions conduct conducted conference confidence confirmed conflict congress connected connection conservative consider considered considering constant constantly constitution construction consumer contact contain contains content contest context continue continued continues contract control controlled convention conversation cool copy core corner corporate corporation correct cost costs could council count counter countries country county couple course court cover coverage covered covers crash crazy cream create created creating creation creative credit crew crime criminal crisis critical crowd crown cry crying cultural culture cup current currently customer customers cut cute cutting cycle d da dad daily damage damn dance dancing danger dangerous dark data date dates dating daughter day days dc de dead deal dealing deals dear death deaths debate debt debut decade decades december decide decided decision decisions declared dedicated defeat defence defense defined definitely definition degree degrees deliver delivered delivery demand democracy democratic democrats department depending depends depression depth deputy describe described description deserve design designed desire despite destroy destroyed detail detailed details determine determined develop developed developing development device devices dick did die died diet difference differences different difficult digital dinner direct directed direction directly director dirty discovered discuss discussion disease display distance distribution district division do doctors document documents does dog dogs doing dollar dollars domestic don done dont door doors double doubt down download dr draft drama draw drawing drawn dream dreams dress drink drinking drive driven driver drivers driving drop dropped drug drugs drunk dry dude due dumb during duty dying e each earlier early earned earth easier easily east eastern easy eat eating economic economy ed edge edition editor education educational effect effective effects effort efforts eggs eight either el elected election elections electric electronic elements else em email emergency emotional empire employee employees employment empty en end ended ending ends enemy energy engaged engine engineer engineering england english enjoy enjoyed enough ensure enter entered entertainment entire entirely entitled entry environment environmental episode equal equipment equivalent era error escape especially essential established estate estimated et etc eu europe european even evening event events eventually ever every everybody everyone everything everywhere evidence evil ex exact exactly example examples excellent except exchange excited exciting exclusive excuse executive exercise exist existence existing expansion expect expected expensive experience experienced experiences expert experts explain explained exposed express expressed expression extended external extra extreme extremely eye eyes f face facebook faces facilities facility facing fact factor factors factory facts fail failed failure fair fairly faith fake fall falling falls false familiar families family famous fan fans fantastic fantasy far farm fashion fast faster fat father fault favor favorite favourite fear feature features february fed federal fee feed feel feeling feelings feels fees feet fell fellow felt female festival few field fifth fight fighting figure figures file fill filled film films final finally finance financial find finding finds fine fingers finish finished fire fired firm first fish fit five fix fixed flag flat flight floor florida flow fly flying focus focused folks follow followed following follows food foot football for force forced forces foreign forest forever forget forgot form formed former forms forward found foundation founded four fourth frame france free freedom frequently fresh friday friend friendly friends from front fruit ft fuck fucked fucking fuel full fully fun function functions fund funding funds funny further future g gain game games gang garden gas gave gender general generally generation german germany get gets getting giant gift girl girlfriend girls give given gives giving glad global go goal goals god goes going gold golf gone gonna good goods google got gotta government governor grab grace grade graduate grand granted great greater greatest green grew ground group groups grow growing grown growth guard guess guest guide guilty gun guns guy guys h ha had haha hair half hand handle hands hang happen happened happening happens happy hard harder hardly has hat hate have having he head headed heads health healthy hear heard hearing heart heat heaven heavily heavy height held hell hello help helped helping helps her here hero herself hey hi hidden hide high higher highest highly him himself his historical history hit hits hold holding holds hole holiday hollywood holy home homes honest honestly hong honor hope hopefully hoping horse hospital host hot hotel hour hours house houses housing how however http huge human humans hundred hundreds hurt husband i ice id idea ideas identified identify identity if ii iii ill illegal im image images imagine immediate immediately impact importance important impossible improve improved in inc incident include included includes including income increase increased increasing incredible indeed independence independent index india indian individual individuals industrial industry influence info information initial injured injury inside inspired instance instead institute institutions insurance intelligence intended interest interested interesting interests interior internal international internet interview into introduced introduction investigation investment invited involved iran ireland irish iron is island israel issue issued issues it italian italy item items its itself j jack jail jan january japan japanese jersey jewish job jobs join joined joint joke journal journey joy jr judge july jump june just justice k keep keeping keeps kept key kick kid kids kill killed killing kind kinda kinds king kingdom kiss kitchen knew know knowing knowledge known knows korea l la labor labour lack ladies lady laid lake land language large largely larger largest last late later latest latter laugh laughing launch launched law laws lawyer lay lead leader leaders leadership leading leads league learn learned learning least leave leaves leaving led left leg legal legislation legs length less let lets letter letters letting level levels liberal library license lie lies life light lights like liked likely likes limit limited line lines link linked links list listed listen listening literally literature little live lived lives living ll load loan loans local located location lock lol london long longer look looked looking looks lord los lose losing loss lost lot lots loud love loved lovely loves low lower luck lucky lunch lying m ma machine mad made magazine magic mail main mainly maintain maintenance major majority make makes making male man manage managed management manager manchester manner manufacturing many map march marine mark market marketing markets marriage married mass massive match matches material materials matt matter matters max maximum may maybe mayor me mean meaning means meant measure measures meat media medical medicine medium meet meeting member members memory men mental mention mentioned mess message messages met metal method methods mexico michigan mid middle might mile military milk million millions mind mine minimum mining minister ministry minor minute minutes miss missed missing mission mistake mix mixed mm mobile mode model models modern mom moment moments monday money month months more morning most mostly mother motion motor mountain mouth move moved movement moves movie movies moving mr mrs ms much multi multiple murder museum music musical muslim must my myself n name named names nation national nations native natural nature navy near nearby nearly necessary neck need needed needs negative neither net network never new news newspaper next nfl nice night nine no nobody noise non none nor normal normally north northern nose not note noted notes nothing notice noticed novel november now nuclear number numbers numerous o obama object objects obvious obviously occurred ocean october of off offer offered offering offers office officer officers official officially officials often oh ohio oil ok okay old older on once one ones online only onto open opened opening operating operation operations opinion opportunities opportunity opposed opposite opposition option options or orange order ordered orders organization organizations organized origin original originally other others otherwise our ourselves out outside over overall own owned owner owners p pacific pack page paid pain paint painting pair pakistan panel paper papers parents park parliament part particular particularly parties partner partners parts party pass passed passing past path patient patients pattern pay paying payment pc peace peak people per percent perfect perfectly perform performance performed performing perhaps period permanent person personal personality personally personnel perspective phase phone photo photos physical pick picked picture pictures piece pieces pilot pink place placed places plan plane planet planned planning plans plant plants plastic plate platform play played player players playing plays please pleasure plenty plot plus pm point points police policies policy political politicians politics pool poor pop popular population port portion position positions positive possibility possible possibly post posted posts potential pounds power powerful practice practices pre prefer pregnant premier prepare prepared presence present presented president presidential press pressure pretty prevent previous previously price prices primary prime princess principal print prior prison private prize pro probably problem problems process produce produced product production products professional professor profile profit program programme programs progress project projects promise promote proof proper properly properties property proposed protect protected protection protein proud prove provide provided provides providing public published pull pulled purchase pure purpose purposes push put puts putting q quality quarter queen question questions quick quickly quiet quit quite quote r race radio rain raise raised ran random range rare rate rates rather raw re reach reached reaction read reading ready real reality realize realized really reason reasonable reasons receive received receiving recent recently recognize recognized recommend record recorded recording records recovery red reduce reduced reference referred reform refused regarding region regional regions register registered regular regularly related relations relationship relationships relatively release released relevant relief religion religious remain remained remaining remains remember remove removed rent replace replaced report reported reporting reports represent representative representatives represented republic republican request require required requirements requires research reserve residents resistance resolution resources respect respond response responsibility responsible rest restaurant result results retail retirement return returned returns revealed revenue review reviews revolution ride right rights rise rising risk river road roads rock role roll roof room rooms round route row royal rule rules run running runs rural russia russian s sad safe safety said sale salt same sample san sat saturday save saved saving saw say saying says scale scared scene scenes schedule scheme school schools science scientific score scored scotland scottish screen sea search season seasons seat seats second secondary seconds secret secretary section sector secure security see seeing seek seeking seem seemed seems seen sees selected selection self sell selling semi senate senator send sending senior sense sent sentence separate september series serious seriously serve served service services serving session set sets setting seven several severe sex sexual shall shame shape share shared shares sharing she shift ship shipping ships shirt shit shoes shoot shooting shop shopping short shot shots should show showed showing shown shows shut sick side sides sight sign signal signed significant significantly signs silver similar simple simply since sing singer singing single sir sister sit site sites sitting situation six size skills skin sky sleep sleeping slightly slow slowly small smaller smile smoke smoking so social society soft software solar sold soldiers solid solo solution some somebody somehow someone something sometimes somewhat somewhere son song songs soon sorry sort soul sound sounds source sources south southern soviet space spain spanish speak speaking special species specific specifically speech speed spend spending spent spirit split spoke sport sports spot spread spring squad square st stadium staff stage stand standard standards standing stands star stars start started starting starts state stated statement statements states station statistics status stay stayed staying steam steel step steps stick still stock stood stop stopped storage store stores stories storm story straight strange strategy stream street streets strength stress strike strong stronger structure struggle stuck student students studies studio study stuff stupid style sub subject success successful such suddenly suffered suffering sugar suggest suggested suicide suit summer sun sunday super supply support supported supporting suppose supposed supreme sure surely surface surgery surprise surprised survey survive suspect swear sweet switch sydney system systems t table take taken takes taking talent talk talked talking talks tall target task taste taught tax taxes tea teach teacher teachers teaching team teams tech technical techniques technology teeth television tell telling tells temperature ten tend term terms terrible territory test testing tests texas text than thank thanks that thats the theatre their them theme themselves then theory therapy there therefore these they thing things think thinking thinks third this those though thought thoughts thousand thousands threat three through throughout throw thursday thus ticket tickets tie tight till time times tiny tip tips tired title to today together told tomorrow tonight too took tool tools top total totally touch tough tour tournament toward towards town track trade trading traditional traffic train trained training transfer transport transportation travel treat treated treatment tree trees trend trial tried tries trip troops trouble truck true truly trump trust truth try trying tuesday turkey turn turned turning turns tv twenty twice twitter two type types typical typically u uk ultimate ultimately un unable under understand understanding understood unfortunately union unique unit united units universe university unknown unless unlike until up update updated upon upper upset urban us usa use used useful user users uses using usual usually v valley valuable value values van variety various ve vehicle vehicles version very via vice victim victims victory video videos view views village violence virginia vision visit voice volume vote voted votes voting vs w wait waiting wake wales walk walked walking wanna want wanted wants war warm warning wars was waste watch watched watching water wave way ways we weak wealth weapon weapons wear wearing weather web website wedding wednesday week weekend weekly weeks weight weird welcome well went were west western wet what whatever when whenever where whether which while white who whole whom whose why wide widely wife wild will willing win wind window windows wine wing winner winning wins wish with within without witness woman women won wonder wonderful wondering word words work worked workers working works world worldwide worried worry worse worst worth would wow write writer writers writing written wrong wrote x y ya yard yards yeah year years yellow yes yesterday yet york you young younger your yours yourself youth youtube zero zone'.split(' '));

// Plain-English redaction rules, read in the browser with no AI model.
// The same reader as scrubpii's teach() in Python (scrubpii/src/scrubpii/_english.py).
//   redact any ###-#####-##-RC as an RC code     (# digit, @ letter, ? letter or digit, * any run)
//   hide codes like AB-1234 as order number
//   redact 8 digit numbers after "member" as member id
//   redact Globex, Initech and Umbrella as client
//   never redact support@acme.com
//   redact PO then 3 to 9 digits as po number      (pieces in order: words, counts, separators)
//   redact TIG, an optional dash, then 2 to 5 numbers (case sensitive)
//   regex: INV-\d{4,8}   or   /inv-\d+/i as invoice     (your own regex, as written)

const REDACT = /^(?:please\s+)?(?:redact|hide|mask|remove|scrub|block|blank out|black out|censor|flag|catch|find|treat)(?:\s+|$)/i;
const ALLOW = /^(?:(?:never|don'?t|do not|please don'?t)\s+(?:redact|hide|mask|remove|scrub|touch|flag)|keep|allow|ignore|skip|leave)(?:\s+|$)/i;
const QUOTES = /^["'“”‘’`]+|["'“”‘’`]+$/g;
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\\-]/g, '\\$&');
const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;

const HINT = 'Try something like: redact PO then 3 to 9 digits, or: redact any ###-#####-##-RC as an RC code (# is a digit, @ a letter)';
class RuleError extends Error {
  constructor(why, hint = HINT) { super(hint ? `${why}. ${hint}` : why); }
}

const typeName = (label) => (label.replace(/\b(?:please|thanks?|thank you)\b/gi, '').replace(/[^A-Za-z]+/g, '_').replace(/^_+|_+$/g, '').toUpperCase()) || 'CUSTOM';
const splitList = (s) => s.trim().split(/\s*,\s*(?:and\s+|or\s+)?|\s+(?:and|or)\s+/).map((p) => p.trim().replace(QUOTES, '').trim()).filter(Boolean);

function shape(t, example = false) {
  const rx = [], said = [];
  let i = 0;
  while (i < t.length) {
    const c = t[i];
    let j = i; while (j < t.length && t[j] === c) j++;
    let k = j - i;
    if (c === '#' || (example && /\d/.test(c))) {
      if (example) { j = i; while (j < t.length && /\d/.test(t[j])) j++; k = j - i; }
      rx.push(k === 1 ? '\\d' : `\\d{${k}}`); said.push(n(k, 'digit', 'digits'));
    } else if (c === '@' && !example) {
      rx.push(k === 1 ? '[A-Za-z]' : `[A-Za-z]{${k}}`); said.push(n(k, 'letter', 'letters'));
    } else if (c === '?' && !example) {
      rx.push(k === 1 ? '[A-Za-z0-9]' : `[A-Za-z0-9]{${k}}`); said.push(n(k, 'letter or digit', 'letters or digits'));
    } else if (c === '*' && !example) {
      rx.push('[A-Za-z0-9]+'); said.push('any letters or digits'); j = i + 1;
    } else if (/\s/.test(c)) {
      while (j < t.length && /\s/.test(t[j])) j++;
      rx.push('\\s+'); said.push('a space');
    } else {
      const special = example ? /[\s0-9]/ : /[#@?*\s]/;
      j = i; while (j < t.length && !special.test(t[j])) j++;
      const lit = t.slice(i, j); rx.push(reEsc(lit)); said.push(`"${lit}"`);
    }
    i = j;
  }
  return [`(?<![A-Za-z0-9])${rx.join('')}(?![A-Za-z0-9])`, said.join(', then ')];
}


// ---------- pieces in order: "PO then 3 to 9 digits", "TIG, optional dash, 2-5 numbers" ----------
const NUMWORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20 };
const NUM = '(\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)';
const UNIT = '((?:letters?|characters?|chars?)\\s+or\\s+(?:digits?|numbers?)|(?:digits?|numbers?)\\s+or\\s+letters?|alphanumerics?(?:\\s+characters?)?|(?:capital|upper[- ]?case|lower[- ]?case|small)\\s+letters?|letters?|characters?|chars?|digits?|numbers?|numerals?|nums?)(?:\\s+(?:long|numbers?|codes?))?';
const END = '(?=$|[\\s,;)])';
const toNum = (w) => (/^\d+$/.test(w) ? +w : NUMWORDS[w.toLowerCase()]);
const COUNTS = [
  [`(?:between\\s+|from\\s+)?${NUM}\\s*(?:-|–|to|through|or|and)\\s*${NUM}[\\s-]*${UNIT}`, (m) => [toNum(m[1]), toNum(m[2]), m[3]]],
  [`(?:up\\s+to|at\\s+most|no\\s+more\\s+than|max(?:imum)?(?:\\s+of)?)\\s+${NUM}[\\s-]*${UNIT}`, (m) => [1, toNum(m[1]), m[2]]],
  [`(?:at\\s+least|min(?:imum)?(?:\\s+of)?)\\s+${NUM}[\\s-]*${UNIT}`, (m) => [toNum(m[1]), Infinity, m[2]]],
  [`${NUM}\\s*(?:\\+|or\\s+more)[\\s-]*${UNIT}`, (m) => [toNum(m[1]), Infinity, m[2]]],
  [`(?:exactly\\s+)?${NUM}[\\s-]*${UNIT}`, (m) => [toNum(m[1]), toNum(m[1]), m[2]]],
  [`(?:some|any(?:\\s+number\\s+of)?|one\\s+or\\s+more|several|a\\s+few)\\s+${UNIT}`, (m) => [1, Infinity, m[1]]],
  [UNIT, (m) => (/s$/i.test(m[1]) ? [1, Infinity, m[1]] : [1, 1, m[1]])],
].map(([src, f]) => [new RegExp(`^(?:an?\\s+)?${src}${END}`, 'i'), f]);
const SEPS = { dash: '-', hyphen: '-', minus: '-', space: ' ', blank: ' ', dot: '.', period: '.', 'full stop': '.', slash: '/', backslash: '\\', underscore: '_', colon: ':', 'plus sign': '+', 'hash': '#', 'pound sign': '#', 'number sign': '#' };
const SEPNAME = '(full stop|plus sign|pound sign|number sign|dash|hyphen|minus|space|blank|dot|period|slash|backslash|underscore|colon|hash|separator)s?';
const SEP_RE = new RegExp(`^(?:an?\\s+)?${SEPNAME}((?:\\s*(?:,|/|\\bor\\b)\\s*(?:an?\\s+)?${SEPNAME})*)${END}`, 'i');
const OPT_PRE = /^(?:an?\s+)?(?:optional(?:ly)?|maybe|possibly|perhaps)\s+/i;
const OPT_POST = /^(?:\s*\(optional\)|\s+(?:is\s+)?optional|\s+if\s+any|\s+or\s+nothing)(?=$|[\s,;])/i;
const JOIN = /^(?:\s+|,|;|\band\s+then\b|\bthen\b|\bfollowed\s+by\b|\bplus\b|\band\b|\bwith\b|\bnext\b)+/i;
const CASED = /capital|upper|lower|small/i;
const SEP_ANY = ['-', ' ', '.', '_', '/'];

function sepClass(chars) {
  const set = [...new Set(chars)];
  if (set.length === 1) return set[0] === ' ' ? '\\s' : reEsc(set[0]);
  return `[${set.map((c) => (c === ' ' ? '\\s' : c === '-' ? '\\-' : c.replace(/[\]\\^]/g, '\\$&'))).join('')}]`;
}
const sepWord = (c) => ({ '-': 'a dash', ' ': 'a space', '.': 'a dot', '/': 'a slash', '\\': 'a backslash', _: 'an underscore', ':': 'a colon', '+': 'a plus sign', '#': 'a # sign' }[c]);

function unitOf(word) {
  const w = word.toLowerCase();
  if (/or|alphanumeric|^char/.test(w)) return ['[A-Za-z0-9]', 'letter or digit', 'letters or digits', 'A1B2C3D4E5F6G7H8'];
  if (/letter/.test(w)) {
    if (/capital|upper/.test(w)) return ['[A-Z]', 'capital letter', 'capital letters', 'ABCDEFGHIJKLMNOP'];
    if (/lower|small/.test(w)) return ['[a-z]', 'lowercase letter', 'lowercase letters', 'abcdefghijklmnop'];
    return ['[A-Za-z]', 'letter', 'letters', 'ABCDEFGHIJKLMNOP'];
  }
  return ['\\d', 'digit', 'digits', '1234567890123456'];
}
const quant = (a, b) => (a === b ? (a === 1 ? '' : `{${a}}`) : b === Infinity ? (a === 0 ? '*' : a === 1 ? '+' : `{${a},}`) : `{${a},${b}}`);
const countSaid = (a, b, one, many) => (a === b ? n(a, one, many) : b === Infinity ? `${a} or more ${many}` : `${a} to ${b} ${many}`);

// Returns null when the phrase isn't a list of pieces with at least one count in it.
function readPieces(text) {
  const pieces = []; let r = text.trim(), sawThen = false, gap = null, m;
  while (r) {
    if ((m = JOIN.exec(r))) { if (/then|followed/i.test(m[0])) sawThen = true; gap = (gap || '') + m[0]; r = r.slice(m[0].length); continue; }
    let optional = false;
    if ((m = OPT_PRE.exec(r))) { optional = true; r = r.slice(m[0].length); }
    let piece = null;
    if ((m = /^["“”‘’`']([^"“”‘’`']+)["“”‘’`']/.exec(r))) piece = { kind: 'lit', text: m[1], len: m[0].length };
    if (!piece) for (const [re, f] of COUNTS) {
      if ((m = re.exec(r))) { let [a, b, u] = f(m); if (a > b) [a, b] = [b, a]; piece = { kind: 'count', a, b, unit: u, len: m[0].length }; break; }
    }
    if (!piece && (m = SEP_RE.exec(r))) {
      const names = [m[1], ...[...(m[2] || '').matchAll(new RegExp(SEPNAME, 'gi'))].map((x) => x[1])];
      const chars = names.flatMap((x) => (/separator/i.test(x) ? SEP_ANY : [SEPS[x.toLowerCase()]]));
      piece = { kind: 'sep', chars, len: m[0].length };
    }
    if (!piece) { m = /^[^\s,;]+/.exec(r); piece = { kind: 'lit', text: m[0], len: m[0].length, bare: true }; }
    r = r.slice(piece.len);
    if ((m = OPT_POST.exec(r))) { optional = true; r = r.slice(m[0].length); }
    piece.optional = optional;
    // Plain words with only a space between them ("Order No") stay one phrase.
    const last = pieces[pieces.length - 1];
    if (piece.bare && !optional && last && last.bare && !last.optional && gap && !gap.trim()) last.text += ` ${piece.text}`;
    else pieces.push(piece);
    gap = '';
  }
  if (!pieces.some((p) => p.kind === 'count')) {
    if (sawThen) throw new RuleError("I couldn't tell how many digits or letters come after \"then\"", 'Say it like: PO then 3 to 9 digits, or TIG then 2 letters');
    return null;
  }
  return pieces;
}

// Pieces -> { rx, said, examples, cased }. ci: letters in your words match in any case.
function buildPieces(pieces, ci) {
  const cased = pieces.some((p) => p.kind === 'count' && CASED.test(p.unit));
  const lit = (s) => (ci && cased ? [...s].map((c) => (/[a-z]/i.test(c) ? `[${c.toUpperCase()}${c.toLowerCase()}]` : reEsc(c))).join('') : reEsc(s));
  const rx = [], said = [], ex = ['', ''];
  for (const p of pieces) {
    let part, words, sample;
    if (p.kind === 'lit') {
      part = lit(p.text).replace(/ /g, '\\s+'); words = `"${p.text}"`; sample = p.text;
    } else if (p.kind === 'count') {
      if (p.b !== Infinity && p.b > 200) throw new RuleError(`${p.b} is more ${unitOf(p.unit)[2]} than a rule can look for (200 at most)`, '');
      if (p.b === 0) throw new RuleError('a count of 0 matches nothing', '');
      const [cls, one, many, pool] = unitOf(p.unit);
      part = cls + quant(p.a, p.b); words = countSaid(p.a, p.b, one, many);
      sample = pool.repeat(Math.ceil(Math.max(p.a, 1) / pool.length) + 1).slice(0, Math.max(p.a, 1));
    } else {
      part = sepClass(p.chars); const ws = [...new Set(p.chars)].map(sepWord);
      words = ws.length > 3 ? 'a separator (dash, space, dot, underscore or slash)' : ws.join(' or '); sample = p.chars[0];
    }
    if (p.optional) { part = `(?:${part})?`; words = `${p.kind === 'lit' ? 'optionally ' : 'optionally '}${words}`; }
    rx.push(part); said.push(words);
    ex[0] += p.optional ? '' : sample; ex[1] += sample;
  }
  const body = rx.join('');
  if (new RegExp(`^(?:${body})$`).test('')) throw new RuleError('every piece of that rule is optional, so it would match empty text', 'Make at least one piece required');
  const first = pieces[0], lastP = pieces[pieces.length - 1];
  const edgeL = first.kind === 'sep' ? '' : '(?<![A-Za-z0-9])', edgeR = lastP.kind === 'sep' ? '' : '(?![A-Za-z0-9])';
  return { rx: `${edgeL}${body}${edgeR}`, said: said.join(', then ') + ', with nothing else in between', examples: [...new Set(ex)], cased, hasWords: pieces.some((p) => p.kind === 'lit') };
}

function what(rest, ci = true) {
  let r = rest.trim().replace(QUOTES, '');
  const m0 = /^(?:any|all|every|each|the)\s+/i.exec(r);
  const anyWord = !!m0; if (m0) r = r.slice(m0[0].length);
  let m = /^(?:\w+\s+){0,3}?(?:that\s+)?(?:look(?:s|ing)?\s+like|shaped\s+like|formatted\s+like|like|such\s+as|in\s+the\s+form(?:at)?\s+(?:of\s+)?)\s*(.+)$/i.exec(r);
  if (m && !/[#@?*]/.test(m[1])) {
    const ex = m[1].trim().replace(QUOTES, ''); const [rx, said] = shape(ex, true);
    return { rx, said: `anything shaped like ${ex}: ${said}` };
  }
  if (m) r = m[1].trim().replace(QUOTES, '');
  m = /^(\d+)\s*(?:-|to|or)\s*(\d+)[\s-]*digits?(?:\s+\w+)?$/i.exec(r) || /^(?:\w+\s+)?(?:with|of)\s+(\d+)\s*(?:-|to|or)\s*(\d+)\s+digits$/i.exec(r);
  if (m) { const [a, b] = [+m[1], +m[2]].sort((x, y) => x - y); return { rx: `(?<!\\d)\\d{${a},${b}}(?!\\d)`, said: `any number with ${a} to ${b} digits` }; }
  m = /^(\d+)[\s-]*digits?(?:\s+\w+)?$/i.exec(r) || /^(?:\w+\s+)?(?:with|of)\s+(\d+)\s+digits$/i.exec(r);
  if (m) return { rx: `(?<!\\d)\\d{${+m[1]}}(?!\\d)`, said: `any ${+m[1]}-digit number` };
  if (/^(?:numbers?|digits)$/i.test(r)) return { rx: '(?<!\\d)\\d+(?!\\d)', said: 'any number' };
  m = /^(?:e-?mails?|e-?mail addresses)\s+(?:at|from|ending\s+(?:in|with)|on|@)\s+@?(\S+)$/i.exec(r);
  if (m) { const d = m[1].replace(QUOTES, '').replace(/^@/, ''); return { rx: `[\\w.%+-]+@(?:[\\w-]+\\.)*${reEsc(d)}(?![\\w.-]*\\w)`, said: `any email address at ${d}` }; }
  m = /^(?:\w+\s+)?(?:that\s+)?(?:starts?|starting|begins?|beginning)\s+with\s+(\S+)$/i.exec(r);
  if (m) { const p = m[1].replace(QUOTES, ''); return { rx: `(?<![A-Za-z0-9])${reEsc(p)}[A-Za-z0-9_-]+`, said: `anything starting with ${p}` }; }
  m = /^(?:\w+\s+)?(?:that\s+)?(?:ends?|ending)\s+(?:with|in)\s+(\S+)$/i.exec(r);
  if (m) { const p = m[1].replace(QUOTES, ''); return { rx: `[A-Za-z0-9_-]+${reEsc(p)}(?![A-Za-z0-9])`, said: `anything ending with ${p}` }; }
  const pieces = readPieces(r);
  if (pieces) return buildPieces(pieces, ci);
  if (/^(?:[\w.%+-]+@[\w-]+(?:\.[\w-]+)+|https?:\/\/\S+|www\.\S+)$/.test(r)) return { words: [r], said: `"${r}"` };
  if ((/[#@?*]/.test(r) && !/\s/.test(r.trim())) || /#/.test(r)) { const [rx, said] = shape(r); return { rx, said }; }
  if (anyWord && /\d/.test(r) && !/\s/.test(r)) { const [rx, said] = shape(r, true); return { rx, said: `anything shaped like ${r}: ${said}` }; }
  const words = splitList(r);
  if (!words.length) throw new RuleError("I couldn't find what to redact");
  return { words, said: `the exact words ${words.map((w) => `"${w}"`).join(', ')}` };
}

const CASE_ON = /\s*\(?\b(?:case[- ]sensitive|match(?:ing)?\s+case|exact\s+case|same\s+case|exactly\s+as\s+written)\b\)?/i;
const CASE_OFF = /\s*\(?\b(?:case[- ]insensitive|any\s+case|ignore\s+case|ignoring\s+case|upper\s+or\s+lower\s*case)\b\)?/i;
const RAW = /^(?:(?:a\s+)?(?:regex|regexp|regular\s+expression|pattern)\s*:?\s+)(.+?)$|^\/(.+)\/([a-z]*)(?:\s+(?:as|labeled|called)\s+(?:an?\s+|the\s+)?(.+?))?$/i;

// Your own regex, used as written. /x/i style flags are honored; "regex: x" is case-sensitive.
function rawRule(m, action, sentence) {
  let src, flags = '', label = null;
  if (m[2] !== undefined) { src = m[2]; flags = m[3]; label = m[4] || null; }
  else {
    src = m[1].trim();
    const lm = /\s+(?:as|labeled|called)\s+(?:an?\s+|the\s+)?([A-Za-z][A-Za-z _-]*)$/i.exec(src);
    if (lm) { label = lm[1]; src = src.slice(0, lm.index); }
    if (CASE_OFF.test(src) && !/[\\[(]/.test(src.match(CASE_OFF)[0])) { flags = 'i'; src = src.replace(CASE_OFF, ''); }
  }
  if (/[^gimsuy]/.test(flags)) throw new RuleError(`"${flags}" isn't a regex flag I can use (only i, m, s and u)`, '');
  const ci = flags.includes('i');
  let re;
  try { re = new RegExp(src, `g${[...new Set(flags.replace(/[gy]/g, ''))].join('')}`); }
  catch (e) { throw new RuleError(`that regex doesn't work: ${e.message.replace(/^Invalid regular expression: /, '')}`, 'Check the brackets and backslashes, or describe it in words instead, like: PO then 3 to 9 digits'); }
  if (re.test('')) throw new RuleError('that regex matches empty text, so it would match everywhere', 'Make sure something in it is required, like \\d+ instead of \\d*');
  re.lastIndex = 0;
  const type = label ? typeName(label) : 'CUSTOM';
  const caseSaid = ci ? 'any case' : 'exact case';
  const explain = action === 'allow' ? `Never redact text matching your regex /${src}/ (${caseSaid})` : `Redact text matching your regex /${src}/ (${caseSaid}), labeled [${type}]`;
  return { action, type, re, context: [], explain, sentence: sentence.trim(), source: src, caseSensitive: !ci, raw: true, examples: [] };
}

function parseRule(sentence) {
  let s = sentence.trim().replace(/[.!]+$/, '');
  if (!s) throw new RuleError('the rule is empty');
  let action = 'redact', m = ALLOW.exec(s);
  if (m) { action = 'allow'; s = s.slice(m[0].length); }
  else if ((m = REDACT.exec(s))) s = s.slice(m[0].length);
  if ((m = RAW.exec(s.trim()))) return rawRule(m, action, sentence);
  if (/^\/.*\/[a-z]*$/i.test(s.trim()) || /^\/[^/]+$/.test(s.trim())) throw new RuleError('that looks like a regex but it isn\'t closed with a /', 'Write it like /PO\\d{3,9}/ or regex: PO\\d{3,9}');
  let caseSensitive = false;
  if ((m = CASE_ON.exec(s))) { caseSensitive = true; s = (s.slice(0, m.index) + s.slice(m.index + m[0].length)).trim(); }
  else if ((m = CASE_OFF.exec(s))) s = (s.slice(0, m.index) + s.slice(m.index + m[0].length)).trim();
  s = s.replace(/[\s,]+$/, '');
  let label = null;
  m = /\s+(?:as|label(?:l)?ed(?:\s+as)?|called|named|with the label)\s+(?:an?\s+|the\s+)?([^"]+?)\s*$/i.exec(s);
  if (m && action === 'redact') { label = m[1]; s = s.slice(0, m.index); }
  let context = [];
  m = /\s+(?:that\s+comes?\s+|when\s+(?:it\s+)?(?:comes?\s+)?|if\s+(?:it\s+)?(?:comes?\s+)?)?(?:right\s+|just\s+)?(?:after|following|next\s+to|near|preceded\s+by|behind)\s+(?:the\s+)?(?:words?\s+|phrases?\s+|labels?\s+)?(.+)$/i.exec(s);
  if (m) { context = splitList(m[1]).map((c) => c.toLowerCase()); s = s.slice(0, m.index); }
  const w = what(s, !caseSensitive);
  const type = label ? typeName(label) : 'CUSTOM';
  const source = w.rx || `(?<![\\w])(?:${[...w.words].sort((a, b) => b.length - a.length).map(reEsc).join('|')})(?![\\w])`;
  // Capital/lowercase pieces need a case-sensitive regex; your words then carry their own [Pp][Oo] classes.
  const flags = caseSensitive || w.cased ? 'g' : 'gi';
  const caseSaid = caseSensitive ? ' (exact case)' : w.cased && !w.hasWords ? '' : ' (any case)';
  const explain = action === 'allow' ? `Never redact ${w.said}${caseSaid}`
    : `Redact ${w.said}${context.length ? ` when it comes right after ${context.map((c) => `'${c}'`).join(' or ')}` : ''}${caseSaid}, labeled [${type}]`;
  return { action, type, re: new RegExp(source, flags), context, explain, sentence: sentence.trim(), source, caseSensitive, examples: w.examples || (w.words ? w.words.slice(0, 2) : []) };
}

const contextOk = (rule, low, start) => {
  const before = low.slice(Math.max(0, start - 40), start);
  return rule.context.some((c) => new RegExp(`${reEsc(c)}[\\s:#.\\-]*(?:[a-z.]{1,6}[\\s:#.\\-]+){0,2}$`).test(before));
};

// Spans the rules find: { type, start, end, why }.
function ruleSpans(text, rules) {
  const low = text.toLowerCase(), out = [];
  for (const r of rules) {
    if (r.action !== 'redact') continue;
    for (const m of text.matchAll(r.re)) {
      if (!m[0]) continue;
      if (r.context.length && !contextOk(r, low, m.index)) continue;
      out.push({ type: r.type, start: m.index, end: m.index + m[0].length, why: `your rule: "${r.sentence}"` });
    }
  }
  return out;
}

function isAllowed(value, rules) {
  return rules.some((r) => r.action === 'allow' && new RegExp(`^(?:${r.re.source})$`, r.re.flags.replace('g', '')).test(value.trim()));
}

// Shared detection engine for every tool on this site.
// The fine-tuned DistilBERT model (models/pii-distilbert-v5) runs in the
// visitor's browser with transformers.js, then checksum and format rules
// double-check it. Nothing is sent to a server.
// transformers.js is loaded only when the model is, so the rules keep working when
// the CDN is blocked or offline. (extension/build.py drops the TF_ lines.)
let Tensor;

const MODEL_ID = 'pii-distilbert-v5';
// The model learned on short texts and finds much more in long ones when it
// reads them in short windows (see benchmarks/compare.md), so pack about 126 pieces.
const MAX_TOKENS = 126;

// Friendly names and colors for the model's labels. Unknown labels still work.
const KNOWN = {
  NAME: ['Name', '#5cdbb6'], PERSON: ['Name', '#5cdbb6'], PER: ['Name', '#5cdbb6'],
  EMAIL: ['Email', '#7aabff'],
  PHONE: ['Phone', '#f0b75a'], PHONE_NUMBER: ['Phone', '#f0b75a'],
  CREDIT_CARD: ['Card number', '#ff7a9c'], CARD: ['Card number', '#ff7a9c'], CC: ['Card number', '#ff7a9c'], CREDIT_CARD_NUMBER: ['Card number', '#ff7a9c'],
  SSN: ['SSN', '#c792ff'], US_SSN: ['SSN', '#c792ff'],
  ADDRESS: ['Address', '#6fd3ff'], LOC: ['Location', '#6fd3ff'], LOCATION: ['Location', '#6fd3ff'],
  DATE: ['Date', '#e6e36a'], DOB: ['Date of birth', '#e6e36a'],
  IP: ['IP address', '#ffa26b'], IP_ADDRESS: ['IP address', '#ffa26b'],
  ACCOUNT: ['Account no.', '#b8e986'], BANK_ACCOUNT: ['Account no.', '#b8e986'],
  IBAN: ['IBAN', '#b8e986'], PASSPORT: ['Passport', '#9fd6ff'], DRIVER_LICENSE: ["Driver's license", '#a0f0c8'],
  API_KEY: ['API key', '#f78fe0'], ID_NUMBER: ['ID number', '#ffd27a'], DATE_OF_BIRTH: ['Date of birth', '#e6e36a'],
  USERNAME: ['Username', '#d6a2ff'], PASSWORD: ['Password', '#ff9f6b'],
  SECRET: ['Secret', '#ff9f6b'], PRIVATE_KEY: ['Private key', '#f78fe0'], PROFILE_URL: ['Profile link', '#9fd6ff'], MAC_ADDRESS: ['MAC address', '#ffa26b'],
};
const tokName = (t) => typeInfo(t).name.toUpperCase().replace(/'/g, '').replace(/[^A-Z]+/g, '_');
const EXTRA_COLORS = ['#ff9f6b', '#9fd6ff', '#d6a2ff', '#a0f0c8', '#ffd27a'];
const typeInfo = (t) => {
  const k = t.toUpperCase();
  if (KNOWN[k]) return { name: KNOWN[k][0], color: KNOWN[k][1] };
  let h = 0; for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { name: t.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()), color: EXTRA_COLORS[h % EXTRA_COLORS.length] };
};
const isCard = (t) => /CARD|CREDIT|^CC$/i.test(t);
const isSsn = (t) => /SSN/i.test(t);
const isPhone = (t) => /PHONE/i.test(t);
const isIban = (t) => /IBAN/i.test(t);
function ibanOk(s) {
  const v = s.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(v)) return false;
  let r = 0;
  for (const c of v.slice(4) + v.slice(0, 4)) for (const d of String(parseInt(c, 36))) r = (r * 10 + +d) % 97;
  return r === 1;
}
// Well-known API key formats. Matches are redacted even if the model is unsure.
const API_KEY_RE = /\b(?:(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{16,}|sk-ant-[A-Za-z0-9_-]{32,}|sk-(?:proj-)?[A-Za-z0-9_-]{32,}|(?:AKIA|ASIA)[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|glpat-[A-Za-z0-9_-]{20,}|npm_[A-Za-z0-9]{36}|hf_[A-Za-z0-9]{30,}|shp(?:at|ss|ca)_[a-fA-F0-9]{32}|xox[abprs]-[A-Za-z0-9-]{20,}|AIza[0-9A-Za-z_-]{35}|SG\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}|eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,})/g;
// Secrets written as key=value or "key": "value" (passwords, tokens, client secrets).
const SECRET_KV_RE = /\b(?:pass(?:word|wd|phrase)?|pwd|secret|client_?secret|api_?key|apikey|access_?key|secret_?key|access_?token|auth_?token|refresh_?token|private_?key|token)["']?\s*[:=]\s*["']?(?<v>(?![\[<{*•]|\$\{|null\b|none\b|true\b|false\b|undefined\b|redacted\b|xxx)[^\s"',;&<>]{4,})/gi;
const BEARER_RE = /\b(?:Bearer|Basic|Token)\s+(?<v>[A-Za-z0-9._~+\/-]{16,}=*)/g;
const URL_PASS_RE = /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s:@\/]{1,64}:(?<v>[^\s@\/]{3,128})@/gi;
const PEM_RE = /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----[\s\S]+?-----END (?:[A-Z]+ )*PRIVATE KEY-----/g;
// Key hints in logs and JSON: user=jalvarez, "name": "Priya Raman".
const USER_KV_RE = /\b(?:user(?:_?name)?|login|uid|owner|assignee|author|handle)["']?\s*[:=]\s*["']?(?<v>[A-Za-z][A-Za-z0-9._-]{2,31})(?![A-Za-z0-9._-]*@)(?=["'\s,;&)}\]]|$)/g;
const NAME_KV_RE = /\b(?:(?:(?:full|first|last|given|family|display|customer|contact|patient|employee)_?name)["']?\s*[:=]\s*["']?(?<v>\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+){0,3})|name["']?\s*[:=]\s*["']?(?<v2>\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+){1,3}))(?=["'\s,;&)}\]]|$)/gu;
const PROFILE_RE = /(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com\/in|facebook\.com|instagram\.com|twitter\.com|x\.com|tiktok\.com\/@|threads\.net\/@)\/?[A-Za-z0-9_.-]{1,60}[A-Za-z0-9_-]/gi;
const IPV6_RE = /(?<![\w:])(?=[0-9A-Fa-f:]*:[0-9A-Fa-f]*:)[0-9A-Fa-f:]{2,39}(?![\w:])/g;
const MAC_RE = /(?<![\w:-])[0-9A-Fa-f]{2}(?:[:-][0-9A-Fa-f]{2}){5}(?![\w]|[:-][0-9A-Fa-f])/g;   // exactly six pairs, not part of a longer chain
const CARD_RE = /\b[2-6]\d{3}(?:[ -]?\d){9,15}\b/g;
const SSN_RE = /(?<![\w.])\d{3}([-. ])\d{2}\1\d{4}(?!\w|\.\d)/g;
const SSN_BARE_RE = /(?:ssn|social security(?: number| no\.?)?)\W{0,12}(?<v>\d{9})\b/gi;
// Phone numbers with a made-up area code still count when the text says they're
// phone numbers ("call 1-800-123-4567") or they're written only the way phones are.
const PHONE_WORDS_RE = /(?:phone|tel\b|tel\.|telephone|call|contact|mobile|cell|fax|text me|whatsapp|reach (?:me|us)|hotline|helpline|toll[- ]free|teléfono|telefono|móvil|movil|llam|téléphone|telefon|handy)/i;
const PHONE_RE = /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\b\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g;
const FORMATTED_PHONE_RE = /(?<![\w+-])(?:\+?1[ .-])?\(\d{3}\) ?\d{3}[ .-]\d{4}\b|(?<![\w+-])\+?1-\d{3}-\d{3}-\d{4}\b/g;
const INTL_PHONE_RE = /(?<![\w+])(?:\[\+\d{1,3}\]|\+\d{1,3})(?:[ .-]?(?:\(\d{1,5}\)|\d{1,5})){1,5}(?![\w-])/g;
// US health identifiers, each checked the way the issuer checks it.
const NPI_RE = /\bNPI(?:\s*(?:number|no\.?|#))?\W{0,6}(?<v>\d{10})\b/gi;
const MBI_RE = /(?<![A-Z0-9])[1-9][AC-HJKMNP-RT-Y][AC-HJKMNP-RT-Y0-9]\d-?[AC-HJKMNP-RT-Y][AC-HJKMNP-RT-Y0-9]\d-?[AC-HJKMNP-RT-Y]{2}\d{2}(?![A-Z0-9])/gi;
const DEA_RE = /(?<![A-Za-z0-9])[ABCDEFGHJKLMPRSTUX][A-Z9]\d{7}(?![A-Za-z0-9])/g;
const npiOk = (v) => v.length === 10 && luhn('80840' + v);
const deaOk = (v) => { const d = [...v.slice(2)].map(Number); return d.length === 7 && (d[0] + d[2] + d[4] + 2 * (d[1] + d[3] + d[5])) % 10 === d[6]; };
const intlPhoneOk = (v) => { const n = v.replace(/\D/g, '').length; return n >= 8 && n <= 15; };
function ipv6Ok(v) {
  const halves = v.split('::');
  if (halves.length > 2) return false;
  const groups = halves.map((h) => (h ? h.split(':') : []));
  if (groups.flat().some((g) => !/^[0-9a-f]{1,4}$/i.test(g))) return false;
  const n = groups.flat().length;
  return halves.length === 2 ? n <= 7 : n === 8;
}
const ssnOk = (v) => { const m = /^(\d{3})[-. ]?(\d{2})[-. ]?(\d{4})$/.exec(v.trim()); return !!m && m[1] !== '000' && m[1] !== '666' && m[1][0] !== '9' && m[2] !== '00' && m[3] !== '0000'; };
// ---------- names, addresses, personal dates and labeled IDs, found by rules ----------
// These run in every mode, so rules-only tools (Paste Guard, Log Scrubber, scans)
// find the same kinds of personal data as the model does. scrubpii/__init__.py
// carries the same patterns; tests/fixtures/rules.json keeps the two in step.
const UPC = 'A-ZÀ-ÖØ-Þ', LOC_ = 'a-zß-öø-ÿ', LETTER = `A-Za-zÀ-ÖØ-öø-ÿ`;
const NW = `[${UPC}](?:['’][${UPC}])?[${LOC_}]+(?:[${UPC}][${LOC_}]+)?(?:['’-](?!s(?![${LETTER}]))[${UPC}]?[${LOC_}]+)*`;   // one capitalized name word
const PARTICLE = '(?:(?:van|von|de|del|della|di|da|du|der|den|la|le|bin|ibn|al)\\s+)';
const FULL = `${NW}(?:[ \\t]+${PARTICLE}?${NW}){0,2}`;
// Case-insensitive cue words, written out so the same pattern works in Python and JavaScript.
const ci = (s) => s.replace(/[a-zà-ÿ]/g, (c) => (c.toUpperCase() !== c ? `[${c}${c.toUpperCase()}]` : c));
const cues = (list) => list.map(ci).join('|');
const STRONG_CUES = ['my name is', "my name's", 'name is', 'dear', 'attn', 'attention', 'patient', 'customer', 'client', 'applicant',
  'employee', 'tenant', 'cardholder', 'card holder', 'account holder', 'policyholder', 'policy holder', 'beneficiary', 'insured',
  'guarantor', 'spouse', 'emergency contact', 'next of kin', 'signed', 'signature', 'prepared by', 'submitted by', 'reported by',
  'requested by', 'approved by', 'authorized by', 'referred by', 'witness', 'me llamo', 'mi nombre es', "je m'appelle", 'mon nom est',
  'ich heiße', 'ich heisse', 'mein name ist', 'mi chiamo', 'il mio nome è', 'estimado', 'estimada', 'cher', 'chère', 'sehr geehrte',
  'sehr geehrter', 'gentile', 'paciente', 'patiente', 'patient\\(in\\)', 'paziente'];
const GREETINGS = ['hi', 'hello', 'hey', 'dear', 'thanks', 'thank you', 'regards', 'best', 'cheers', 'sincerely', 'love', 'hola', 'bonjour',
  'salut', 'hallo', 'ciao', 'gracias', 'merci', 'danke', 'grazie', 'i am', "i'm", 'this is', 'soy', 'sono', 'je suis', 'ich bin', 'ask', 'call', 'tell', 'cc', 'from', 'with', 'contact'];
const CUE_NAME_RE = new RegExp(`(?<![${LETTER}])(?:${cues(STRONG_CUES)})(?:[ \\t]*[:,-])?[ \\t]+(?:(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof)\\.?[ \\t]+)?(?<v>${FULL})`, 'g');
const GREET_NAME_RE = new RegExp(`(?<![${LETTER}])(?:${cues(GREETINGS)})[ \\t]*,?[ \\t]+(?<v>${NW})(?![${LETTER}])`, 'g');
const TITLE_NAME_RE = new RegExp(`(?<![${LETTER}.])(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof|Sr|Sra|Srta|Mme|Mlle|M\\.|Herr|Frau|Sig\\.ra|Sig|Dott\\.ssa|Dott)\\.?[ \\t]+(?<v>${FULL})`, 'g');
const NAME_LABEL_RE = new RegExp(`(?<![${LETTER}])(?<pre>[${LETTER}]+[ _])?(?:${ci('name')}|${ci('nombre')}|${ci('nom')}|${ci('nome')})[ \\t]*[:=][ \\t]*["']?(?<v>${FULL})`, 'g');
// Every run of capitalized words, tried from each word: "Sarah Johnson", "María García López".
const FIRST_LAST_RE = new RegExp(`(?<![${LETTER}0-9'’-])(?=(?<v>${NW}(?:[ \\t]+${PARTICLE}?${NW}){1,2}))`, 'g');
const LAST_FIRST_RE = new RegExp(`(?<![${LETTER}0-9'’-])(?=(?<v>${NW},[ \\t]+${NW}))`, 'g');
const NOT_SURNAME = new Set('street st avenue ave road rd lane ln drive dr court ct way place boulevard blvd inc llc ltd corp co company group university college hospital clinic bank foundation institute school center centre church county city state park river lake mountain airport station hotel monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december'.split(' '));
// "my name is" names any capitalized words; a role word ("Patient", "Dear", "Name:")
// also starts headings ("Patient Intake Form"), so after one a listed name must appear.
const SELF_CUE_RE = /^(?:my name(?: is|'s)|name is|me llamo|mi nombre es|je m'appelle|mon nom est|ich hei(?:ß|ss)e|mein name ist|mi chiamo|il mio nome è)/i;
const hasKnownName = (v) => v.split(/[\s,]+/).some((w) => FIRST_NAMES.has(w) || LAST_NAMES.has(w));
const isCommon = (w) => COMMON_WORDS.has(w.toLowerCase()) || NOT_SURNAME.has(w.toLowerCase());
// Keep a found name up to its last real name word: "Sarah Johnson Said" -> "Sarah Johnson".
function nameValue(v, { needFirst = false, minWords = 1 } = {}) {
  const words = [...v.matchAll(/\S+/g)];
  if (needFirst && !FIRST_NAMES.has(words[0][0])) return false;
  let keep = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i][0];
    if (/^(?:van|von|de|del|della|di|da|du|der|den|la|le|bin|ibn|al)$/.test(w)) continue;
    if (i === 0 ? (!FIRST_NAMES.has(w) && !LAST_NAMES.has(w) && isCommon(w)) : (isCommon(w) && !(LAST_NAMES.has(w) && !NOT_SURNAME.has(w.toLowerCase())))) break;
    keep = i + 1;
  }
  if (keep < minWords) return false;
  const last = words[keep - 1];
  return v.slice(0, last.index + last[0].length);
}
const NOT_NAME_PRE = /^(?:file|company|business|product|host|domain|server|display|user|screen|brand|project|app|table|column|field|team|group|org|organization|event|device|bucket|key|class|function|variable|model|street|city|place|store|shop|site|page|item|plan|package|account|bank|school|hospital|medication|drug|pet|dog|cat|ship|vessel|course|room|building)[ _]$/i;
// Dates: numbers, or day + month name + year, in English, Spanish, French, German and Italian.
const MONTHS = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?'
  + '|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre'
  + '|janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre'
  + '|januar|jänner|februar|märz|maerz|juni|juli|oktober|dezember|gennaio|febbraio|aprile|maggio|giugno|luglio|settembre|ottobre|dicembre';
const DATE = `(?:\\d{1,2}[/.-]\\d{1,2}[/.-](?:\\d{4}|\\d{2})(?!\\d)|\\d{4}[/.-]\\d{1,2}[/.-]\\d{1,2}(?!\\d)|(?:${MONTHS})\\.?[ \\t]+\\d{1,2}(?:st|nd|rd|th)?,?[ \\t]+\\d{4}|\\d{1,2}(?:st|nd|rd|th|er|º|°)?\\.?[ \\t]+(?:of[ \\t]+|de[ \\t]+)?(?:${MONTHS})\\.?,?[ \\t]+(?:de[ \\t]+)?\\d{4})`;
const DOB_CUES = 'born(?: on| in)?|d\\.?o\\.?b\\.?|date[ _-]of[ _-]birth|birth[ _-]?date|birthday|bday|b-day|fecha de nacimiento|nacid[oa] el|née? le|date de naissance|geboren(?: am)?|geburtsdatum|geb\\.|data di nascita|nat[oa] il';
const DATE_CUES = 'admitted(?: on)?|admission(?: date)?|date of admission|discharged(?: on)?|discharge(?: date)?|date of discharge|date of service|visit(?:ed)?(?: on| date)?|seen on|appointment(?: on| date)?|date of death|died(?: on)?|deceased(?: on)?|passed away(?: on)?|date of injury|injured on|surgery(?: on| date)?|procedure(?: on| date)?|operated on|treated on|diagnosed on|diagnosis date|fecha de ingreso|fecha de alta|fallecid[oa] el|décédée? le|aufgenommen am|entlassen am|gestorben am|ricoverat[oa] il|dimess[oa] il|decedut[oa] il';
const DOB_RE = new RegExp(`\\b(?:${DOB_CUES})(?:[ \\t]+(?:is|was|of))?\\W{0,4}(?<v>${DATE})`, 'gi');
const PERSONAL_DATE_RE = new RegExp(`\\b(?:${DATE_CUES})(?:[ \\t]+(?:is|was|of))?\\W{0,4}(?<v>${DATE})`, 'gi');
// SSNs written other ways: partly masked, by their last four digits, or as an ITIN.
const MASKED_SSN_RE = /(?<![\w*•#-])(?:[Xx*•#]{3}[-. ]?[Xx*•#]{2}[-. ]?\d{4}|\d{3}[-. ]?[Xx*•#]{2}[-. ]?[Xx*•#]{4})(?![\w*•#])/g;
const SSN_LAST4_RE = /\b(?:ssn|social security(?: number)?|social)(?:[ \t]+(?:number|no\.?|#))?[ \t]+(?:ending(?: in| with)?|ends in|last (?:4|four)(?: digits)?(?: (?:are|is))?)\W{0,3}(?<v>\d{4})\b|\blast (?:4|four)(?: digits)? of (?:my |your |the |his |her |their )?(?:ssn|social(?: security(?: number)?)?)\W{0,6}(?:is[ \t]+)?(?<v2>\d{4})\b/gi;
const itinOk = (v) => /^9\d{2}[-. ]?(?:5\d|6[0-5]|7\d|8[0-8]|9[0-24-9])[-. ]?\d{4}$/.test(v);
// IDs written after what they are: "MRN 4471-22", "account no. 00123456", "passport: X1234567".
const ID_VALUE = '(?<v>(?=[A-Za-z0-9-]*\\d)[A-Za-z0-9](?:[A-Za-z0-9-]{2,22}[A-Za-z0-9]))(?![A-Za-z0-9-])';
const ABBR_ID_RE = new RegExp(`\\b(?<k>MRN|EIN|ITIN|TIN|VIN|NHS(?: [Nn]umber| [Nn]o\\.?)?|NINO|DLN?|SIN|NIF|NIE|DNI|CURP|RFC|PPSN|BSN|AHV|SVNR|PESEL)\\b\\W{0,6}(?:is[ \\t]+)?${ID_VALUE}`, 'g');
const WORD_ID_RE = new RegExp(`\\b(?<k>(?:passport|account|acct\\.?|a/c|routing|aba|driver'?s?[ -]licen[cs]e|driving licen[cs]e|codice fiscale|steuer-?id)(?:[ \\t]?(?:number|num|no\\.?|nr\\.?|n[º°o]\\.?|#|id|code|número|numéro|nummer|numero))?|(?:medical record|patient|chart|bank account|checking|savings|policy|member|subscriber|beneficiary|insurance|health plan|medicaid|medicare|loan|mortgage|employee|staff|student|badge|licen[cs]e|permit|tax|taxpayer|national insurance|national id|citizen|voter|vehicle|license plate|serial|pasaporte|passeport|reisepass|passaporto|cuenta|compte|konto|conto)[ \\t]?(?:number|num|no\\.?|nr\\.?|n[º°o]\\.?|#|id|code|número|numéro|nummer|numero))\\W{0,6}(?:is[ \\t]+)?${ID_VALUE}`, 'gi');
const idType = (k) => (/pass|reisepass/i.test(k) ? 'PASSPORT' : /licen|^DLN?$/i.test(k) ? 'DRIVER_LICENSE' : /acc|acct|a\/c|routing|aba|checking|savings|cuenta|compte|konto|conto/i.test(k) ? 'ACCOUNT' : 'ID_NUMBER');
const idOk = (v) => !/^(?:19|20)\d{2}$/.test(v) && !/^\d{1,3}$/.test(v);
const VIN_RE = /\b(?=[A-HJ-NPR-Z0-9]*\d)(?=[A-HJ-NPR-Z0-9]*[A-HJ-NPR-Z])[A-HJ-NPR-Z0-9]{17}\b/g;
function vinOk(v) {
  const val = (c) => (/\d/.test(c) ? +c : 'ABCDEFGHJKLMNPRSTUVWXYZ'.indexOf(c) >= 0 ? [1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 7, 9, 2, 3, 4, 5, 6, 7, 8, 9]['ABCDEFGHJKLMNPRSTUVWXYZ'.indexOf(c)] : -1);
  const w = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
  const sum = [...v].reduce((s, c, i) => s + val(c) * w[i], 0) % 11;
  return (sum === 10 ? 'X' : String(sum)) === v[8];
}
const NINO_RE = /\b(?!BG|GB|NK|KN|TN|NT|ZZ)[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z] ?\d{2} ?\d{2} ?\d{2} ?[A-D]\b/g;
// Street addresses: US style, European style, PO boxes, "City, ST 12345" and "Address: ...".
const STATES = 'AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|PR|GU|VI';
const CAPW = `[${UPC}][${LETTER}'’-]*`;
const CITY = `${CAPW}(?:[ \\t]${CAPW}){0,2}`;
const SUFFIXES = 'Street|St|Avenue|Ave|Av|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way|Place|Pl|Terrace|Ter|Circle|Cir|Highway|Hwy|Parkway|Pkwy|Square|Sq|Trail|Trl|Loop|Alley|Plaza|Pike|Crescent|Cres|Expressway|Expy|Freeway|Fwy|Turnpike|Tpke|Causeway';
const ADDR_UNIT = '(?:,?[ \\t]+(?:Apt|Apartment|Suite|Ste|Unit|Fl|Floor|Rm|Room|Bldg|Building|#)\\.?[ \\t]*#?[ \\t]*[A-Za-z0-9-]{1,6}\\b)?';
const US_TAIL = `(?:,?[ \\t]+${CITY}(?:,[ \\t]*|[ \\t]+)(?:${STATES})\\b(?:[ \\t]+\\d{5}(?:-\\d{4})?)?)?`;
const STREET_RE = new RegExp(`\\b(?!(?:19|20)\\d\\d\\b)\\d{1,6}[A-Za-z]?(?:-\\d{1,5})?,?[ \\t]+(?:(?:N|S|E|W|NE|NW|SE|SW|North|South|East|West)\\.?[ \\t]+)?(?:(?:\\d{1,3}(?:st|nd|rd|th)|${CAPW})[ \\t]+){1,4}?(?:${SUFFIXES})\\.?(?![${LETTER}])(?:[ \\t]+(?:N|S|E|W|NE|NW|SE|SW)\\b\\.?)?${ADDR_UNIT}${US_TAIL}`, 'g');
const EU_TAIL = `(?:,?[ \\t]+\\d{4,5}[ \\t]+${CAPW}(?:[ \\t]${CAPW})?)?`;
const EU_LINK = `(?:(?:de|del|de la|des|du|di|della|dei|degli|delle|le|la|les|el|los|las|d['’])[ \\t]*)`;
const EU_STREET_RE = new RegExp(`(?<![${LETTER}])(?:Calle|C/|Avenida|Avda\\.|Paseo|Plaza|Camino|Carrera|Rue|Boulevard|Chemin|Impasse|Allée|Quai|Via|Viale|Piazza|Corso|Largo|Vicolo|calle|avenida|paseo|rue|chemin|impasse|allée|quai|viale|piazza|corso|vicolo)[ \\t]+${EU_LINK}{0,2}${CAPW}(?:[ \\t]+${EU_LINK}?${CAPW}){0,3},?[ \\t]*(?:n[º°o.]?[ \\t]*)?\\d{1,5}[A-Za-z]?\\b${EU_TAIL}`, 'g');
const FR_STREET_RE = new RegExp(`\\b\\d{1,5}(?:[ \\t]?(?:bis|ter))?,?[ \\t]+(?:rue|avenue|boulevard|bd|place|chemin|impasse|allée|quai|cours|route)[ \\t]+${EU_LINK}?${CAPW}(?:[ \\t]+${EU_LINK}?${CAPW}){0,3}${EU_TAIL}`, 'g');
const DE_STREET_RE = new RegExp(`(?<![${LETTER}])[A-ZÄÖÜ][a-zäöüß]+(?:-[A-ZÄÖÜ][a-zäöüß]+)*(?:straße|strasse|str\\.|weg|gasse|platz|allee|damm|ufer)[ \\t]+\\d{1,4}[a-z]?\\b${EU_TAIL}`, 'g');
const PO_BOX_RE = /\b(?:P\.?[ \t]?O\.?|Post Office)[ \t]*Box[ \t]+\d{1,6}\b/gi;
const CITY_STATE_ZIP_RE = new RegExp(`(?<![${LETTER}])${CITY},[ \\t]*(?:${STATES})[ \\t]+\\d{5}(?:-\\d{4})?\\b`, 'g');
const ADDRESS_KV_RE = new RegExp(`(?<![${LETTER}])(?<pre>(?:email|e-mail|ip|mac|web|url|wallet|bitcoin|btc|eth|server|host|memory)[ _-]?)?(?:${ci('address')}|${ci('addr')}|${ci('dirección')}|${ci('direccion')}|${ci('adresse')}|${ci('indirizzo')}|${ci('anschrift')})["']?[ \\t]*[:=][ \\t]*["']?(?<v>(?=[^\\n"']*\\d)[A-Za-z0-9À-ÿ#][^\\n"';|*(]{5,100}?)(?=[ \\t]*["';|\\n]|[ \\t]*$)`, 'g');
const IBAN_RE = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/g;
// Area codes in use in the US and Canada (from Google's libphonenumber data).
const AREA_CODES = new Set('201 202 203 204 205 206 207 208 209 210 212 213 214 215 216 217 218 219 220 223 224 225 226 227 228 229 231 234 235 236 239 240 242 246 248 249 250 251 252 253 254 256 260 262 263 267 269 270 272 274 276 279 281 283 284 289 301 302 303 304 305 306 307 308 309 310 312 313 314 315 316 317 318 319 320 321 323 325 326 327 329 330 331 332 334 336 337 339 340 341 343 345 346 347 350 351 352 354 360 361 363 364 365 367 368 369 380 382 385 386 401 402 403 404 405 406 407 408 409 410 412 413 414 415 416 417 418 419 423 424 425 428 430 431 432 434 435 437 438 440 441 442 443 445 447 448 450 458 463 464 468 469 470 472 473 474 475 478 479 480 484 500 501 502 503 504 505 506 507 508 509 510 512 513 514 515 516 517 518 519 520 521 522 523 524 525 526 527 528 529 530 531 533 534 539 540 541 544 548 551 557 559 561 562 563 564 566 567 570 571 572 573 574 575 577 579 580 581 582 584 585 586 587 588 600 601 602 603 604 605 606 607 608 609 610 612 613 614 615 616 617 618 619 620 622 623 626 628 629 630 631 633 636 639 640 641 645 646 647 649 650 651 656 657 658 659 660 661 662 667 669 670 671 672 678 680 681 682 683 689 701 702 703 704 705 706 707 708 709 712 713 714 715 716 717 718 719 720 724 725 726 727 728 730 731 732 734 737 740 742 743 747 753 754 757 758 760 762 763 765 769 770 771 772 773 774 775 778 779 780 781 782 784 785 786 787 800 801 802 803 804 805 806 807 808 809 810 812 813 814 815 816 817 818 819 820 825 826 828 829 830 831 832 833 835 838 839 840 843 844 845 847 848 849 850 854 855 856 857 858 859 860 862 863 864 865 866 867 868 870 872 873 876 877 878 879 888 900 901 902 903 904 905 906 907 908 909 910 912 913 914 915 916 917 918 919 920 925 928 929 930 931 934 936 937 938 939 940 941 942 943 945 947 948 949 951 952 954 956 959 970 971 972 973 978 979 980 983 984 985 986 989'.split(' '));
const isUsPhone = (d) => d.length === 10 && d !== '2147483647' && d !== '4294967295' && AREA_CODES.has(d.slice(0, 3)) && /^[2-9]/.test(d[3]);
// Shapes used to grow a partly-found entity to its full extent.
const SHAPES = [
  [/EMAIL/i, /(?<![\p{L}\p{N}._%+-])(?<!:\/\/[^\s@\/]{0,256})[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu],
  [/PHONE/i, /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\b\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g],
  [/SSN/i, /\b\d{3}-\d{2}-\d{4}\b/g],
  [/CARD|CREDIT/i, /\b\d{4}(?:[ -]?\d{4}){2}[ -]?\d{1,7}\b/g],
  [/IP/i, /\b(?:\d{1,3}\.){3}\d{1,3}\b/g],
  [/IBAN/i, IBAN_RE],
  [/API/i, API_KEY_RE],
  [/PASSWORD/i, /[^\s,;]+(?<![.!?])/g],   // the whole password, symbols included
];

const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const personType = () => Object.keys(id2labelTypes).find((t) => /PERSON|NAME|^PER$/i.test(t)) || 'PERSON';
let tokenizer, model, id2label, id2labelTypes = { PERSON: 1, EMAIL: 1, PHONE: 1, SSN: 1, CREDIT_CARD: 1, IBAN: 1, IP_ADDRESS: 1, API_KEY: 1 };
let userRules = [];

// ---------- validators (same idea as the full service) ----------
function luhn(digits) {
  let sum = 0, dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = +digits[i];
    if (dbl) { d *= 2; if (d > 9) d -= 9; }
    sum += d; dbl = !dbl;
  }
  return sum % 10 === 0;
}
function validate(span) {
  const digits = span.text.replace(/\D/g, '');
  if (isCard(span.type)) {
    if (digits.length < 13 || digits.length > 19) return { ok: false, msg: `✗ ${digits.length} digits, not a card number` };
    return luhn(digits) ? { ok: true, msg: '✓ Passes Luhn checksum' } : { ok: false, msg: '✗ Fails Luhn checksum' };
  }
  if (isSsn(span.type)) {
    if (!ssnOk(span.text)) return { ok: false, msg: '✗ Not a valid SSN format' };
    return { ok: true, msg: '✓ Valid SSN format' };
  }
  if (isPhone(span.type) && digits.length < 7) return { ok: false, msg: '✗ Too few digits for a phone number' };
  if (/EMAIL/i.test(span.type) && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(span.text)) return { ok: false, msg: '✗ Not an email address' };
  if (isIban(span.type)) return ibanOk(span.text) ? { ok: true, msg: '✓ Passes IBAN checksum' } : { ok: false, msg: '✗ Fails IBAN checksum' };
  if (/IP/i.test(span.type)) {
    const parts = span.text.split('.');
    if (parts.length !== 4 || parts.some((p) => !/^\d{1,3}$/.test(p) || +p > 255)) return { ok: false, msg: '✗ Not a valid IP address' };
  }
  return null;
}

// ---------- model ----------
// Split text into words the same way BERT's basic tokenizer does (whitespace and
// punctuation), keeping character offsets so results map back onto the text.
function words(text) {
  const out = [];
  for (const m of text.matchAll(/[\p{L}\p{N}\p{M}]+|[^\s\p{L}\p{N}\p{M}]/gu)) out.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  return out;
}
const pieceCache = new Map();
function pieces(word) {
  let ids = pieceCache.get(word);
  if (!ids) { ids = tokenizer.encode(word, { add_special_tokens: false }); if (pieceCache.size > 20000) pieceCache.clear(); pieceCache.set(word, ids); }
  return ids;
}

// The model runs one call at a time (typing and file jobs share it).
let modelQueue = Promise.resolve();
function runModel(feeds) {
  const next = modelQueue.then(() => model(feeds));
  modelQueue = next.catch(() => {});
  return next;
}

async function classify(text, onProgress) {
  const ws = words(text);
  const cls = tokenizer.cls_token_id ?? 101, sep = tokenizer.sep_token_id ?? 102;
  // Pack words into windows of at most MAX_TOKENS pieces.
  const windows = []; let cur = [], n = 0;
  for (const w of ws) {
    const ids = pieces(w.text);
    if (!ids.length) continue;
    // Start a new window when this one is full, or near full at a sentence end.
    const prev = cur[cur.length - 1];
    const atEnd = prev && /[.!?:;]$|\n/.test(prev.text + text.slice(prev.end, w.start));
    if (cur.length && (n + ids.length > MAX_TOKENS || (atEnd && n > MAX_TOKENS * 0.75))) { windows.push(cur); cur = []; n = 0; }
    cur.push({ ...w, ids: ids.slice(0, MAX_TOKENS) }); n += Math.min(ids.length, MAX_TOKENS);
  }
  if (cur.length) windows.push(cur);

  const labeled = [];
  for (const [wi, win] of windows.entries()) {
    // Let the page breathe (and show progress) on long inputs.
    if (onProgress && wi % 4 === 0) { onProgress(wi / windows.length); await new Promise((r) => setTimeout(r)); }
    const ids = [cls]; const firstIdx = [];
    for (const w of win) { firstIdx.push(ids.length); ids.push(...w.ids); }
    ids.push(sep);
    const shape = [1, ids.length];
    const { logits } = await runModel({
      input_ids: new Tensor('int64', BigInt64Array.from(ids, BigInt), shape),
      attention_mask: new Tensor('int64', new BigInt64Array(ids.length).fill(1n), shape),
    });
    const L = logits.dims[2], data = logits.data;
    win.forEach((w, i) => {
      const off = firstIdx[i] * L;
      let max = -Infinity, arg = 0;
      for (let k = 0; k < L; k++) if (data[off + k] > max) { max = data[off + k]; arg = k; }
      let z = 0; for (let k = 0; k < L; k++) z += Math.exp(data[off + k] - max);
      labeled.push({ ...w, label: id2label[arg] ?? 'O', score: 1 / z });
    });
  }
  return mergeSpans(text, labeled);
}

const NEXT_WORD_RE = new RegExp(`^[ \\t]+(${PARTICLE}?${NW})(?![${LETTER}0-9]|[ \\t]*:)`);
const PREV_WORD_RE = new RegExp(`(?<![${LETTER}0-9'’-])(${NW})[ \\t]+$`);
function growNames(text, spans, index) {
  for (const s of spans) {
    if (!/PERSON|NAME|^PER$/i.test(s.type) || s.custom) continue;
    let grew = false;
    for (let n = 0; n < 2; n++) {
      const m = NEXT_WORD_RE.exec(text.slice(s.end, s.end + 60));
      const w = m && m[1].replace(/^\S+\s+(?=\S)/, (p) => (/^(?:van|von|de|del|della|di|da|du|der|den|la|le|bin|ibn|al)\s/.test(p) ? '' : p));
      if (!m || (isCommon(w) && !LAST_NAMES.has(w)) || NOT_SURNAME.has(w.toLowerCase())) break;
      if (spans.some((o) => o !== s && o.start < s.end + m[0].length && o.end > s.end)) break;
      s.end += m[0].length; grew = true;
    }
    const p = PREV_WORD_RE.exec(text.slice(Math.max(0, s.start - 40), s.start));
    if (p && FIRST_NAMES.has(p[1]) && !spans.some((o) => o !== s && o.end > s.start - p[0].length && o.start < s.start)) { s.start -= p[0].length; grew = true; }
    if (grew) index(s);
  }
}

// Turn per-word labels (B-EMAIL, I-EMAIL, O, ...) into whole entities.
function mergeSpans(text, labeled) {
  const spans = []; let open = null;
  for (const w of labeled) {
    if (w.label === 'O') { open = null; continue; }
    const m = /^([BIESLU])-(.+)$/.exec(w.label);
    const prefix = m ? m[1] : 'I', type = m ? m[2] : w.label;
    const gap = open ? text.slice(open.end, w.start) : '';
    // Continue the open entity for I- tags of the same type, or when the word is
    // glued to it with no space (e.g. the model splits "555-123-4567" across labels).
    const continues = open && !/\n/.test(gap) && ((open.type === type && !'BSU'.includes(prefix)) || gap === ''
      || (open.type === type && /PERSON|NAME/i.test(type) && gap === ' ')); // "José" + "Álvarez" is one name
    if (continues) { open.end = w.end; open.scores.push(w.score); open.votes[type] = (open.votes[type] || 0) + 1; }
    else { open = { type, start: w.start, end: w.end, scores: [w.score], votes: { [type]: 1 } }; spans.push(open); }
    if (prefix === 'E' || prefix === 'L' || prefix === 'S' || prefix === 'U') open = null;
  }
  for (const s of spans) s.type = Object.entries(s.votes).sort((a, b) => b[1] - a[1])[0][0];
  // Format rules: an entity grows to the full email/phone/etc. it is part of,
  // and phone vs SSN is settled by shape.
  const shapes = SHAPES.map(([t, re]) => [t, [...text.matchAll(re)].map((m) => [m.index, m.index + m[0].length])]);
  for (const s of spans) {
    for (const [t, ranges] of shapes) {
      if (!t.test(s.type)) continue;
      const r = ranges.find(([a, b]) => s.start < b && s.end > a);
      if (r) { s.start = Math.min(s.start, r[0]); s.end = Math.max(s.end, r[1]); }
    }
    if (isSsn(s.type) || isPhone(s.type)) {
      const t = text.slice(s.start, s.end).trim(), digits = t.replace(/\D/g, '');
      const ssnType = Object.keys(id2labelTypes).find(isSsn), phoneType = Object.keys(id2labelTypes).find(isPhone);
      if (/^\d{3}-\d{2}-\d{4}$/.test(t) && ssnType) s.type = ssnType;
      else if (digits.length >= 10 && digits.length <= 11 && phoneType) s.type = phoneType;
    }
  }
  // Overlap lookups through buckets, so long texts with thousands of finds stay
  // linear. A span is (re)added after it grows; stale entries are filtered out.
  const B = 256, buckets = new Map();
  const index = (s) => { for (let k = Math.floor(s.start / B); k <= Math.floor((s.end - 1) / B); k++) { let l = buckets.get(k); if (!l) buckets.set(k, l = []); l.push(s); } };
  const overlapping = (a, b) => {
    const out = new Set();
    for (let k = Math.floor(a / B); k <= Math.floor((b - 1) / B); k++) for (const s of buckets.get(k) || []) if (s.start < b && s.end > a) out.add(s);
    return [...out];
  };
  const add = (s) => { spans.push(s); index(s); };
  spans.forEach(index);
  // Safety net: a 10-digit number whose first three digits are a real US or
  // Canadian area code (e.g. 662 in "6626341142") is a phone number. It is
  // redacted even if the model missed it, called it something else, or was unsure.
  const phoneType = Object.keys(id2labelTypes).find(isPhone);
  if (phoneType) {
    for (const [a, b] of shapes.find(([t]) => t.test(phoneType))[1]) {
      const d = text.slice(a, b).replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
      if (!isUsPhone(d)) continue;
      const hits = overlapping(a, b);
      if (!hits.length) { add({ type: phoneType, start: a, end: b, scores: [1], rule: 'found', area: d.slice(0, 3) }); continue; }
      for (const s of hits) {
        if (isPhone(s.type) || validate({ type: s.type, text: text.slice(s.start, s.end) })?.ok === false) {
          s.type = phoneType; s.rule = 'confirmed'; s.area = d.slice(0, 3);
          s.start = Math.min(s.start, a); s.end = Math.max(s.end, b); index(s);
        }
      }
    }
  }
  // Same idea for IBANs (with a valid checksum), well-known API key formats,
  // card numbers that pass Luhn and well-formed SSNs.
  const cardOk = (v) => luhn(v.replace(/\D/g, ''));
  const ipOk = (v) => v.split('.').every((p) => +p <= 255);
  for (const [type, re, ok, why, soft, exact] of [['IBAN', IBAN_RE, ibanOk, 'passes the IBAN checksum'], ['API_KEY', API_KEY_RE, () => true, 'matches a known API key format'],
    ['PRIVATE_KEY', PEM_RE, () => true, 'a private key block'],
    ['PASSWORD', SECRET_KV_RE, (v) => !/^\d{1,6}$/.test(v) && !/[()]|^\$|^(?:process|os|env|config|settings|self|this|input|req|request|args|params|form)\./i.test(v) && !/^[A-Za-z_]\w*\.[A-Za-z_][\w.]*$/.test(v), "a value after 'password', 'secret' or 'token'"],
    ['API_KEY', BEARER_RE, (v) => /\d/.test(v) && /[A-Za-z]/.test(v), 'a bearer token'],
    ['PASSWORD', URL_PASS_RE, () => true, 'a password inside a link', false, true],
    ['CREDIT_CARD', CARD_RE, cardOk, 'passes the Luhn checksum'], ['SSN', SSN_RE, ssnOk, 'valid SSN format'],
    ['EMAIL', /(?<![\p{L}\p{N}._%+-])(?<!:\/\/[^\s@\/]{0,256})[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu, () => true, 'email address format'],
    ['IP_ADDRESS', /(?<!\b(?:v|ver|version)\.?\s?)\b(?:\d{1,3}\.){3}\d{1,3}\b(?!\.\d)/gi, ipOk, 'valid IP address'],
    ['IP_ADDRESS', IPV6_RE, ipv6Ok, 'valid IPv6 address'],
    ['PHONE', FORMATTED_PHONE_RE, () => true, 'written like a phone number'],
    ['PHONE', INTL_PHONE_RE, intlPhoneOk, 'international phone number (+country code)'],
    ['PHONE', PHONE_RE, 'context', "phone-shaped number after 'phone', 'call' or 'contact'"],
    ['SSN', SSN_BARE_RE, ssnOk, "9 digits right after 'SSN'"],
    ['ID_NUMBER', NPI_RE, npiOk, 'NPI (provider number) with a valid check digit'],
    ['ID_NUMBER', MBI_RE, () => true, 'Medicare Beneficiary Identifier format'],
    ['ID_NUMBER', DEA_RE, deaOk, 'DEA registration number with a valid check digit'],
    ['MAC_ADDRESS', MAC_RE, () => true, 'MAC address format'],
    ['PROFILE_URL', PROFILE_RE, (v) => !/\/(?:home|login|share|intent|search|explore|hashtag)\/?$/i.test(v), 'a social media profile link'],
    ['DATE_OF_BIRTH', DOB_RE, () => true, "a date right after 'born' or 'DOB'"],
    ['DATE', PERSONAL_DATE_RE, () => true, "a date right after 'admitted', 'discharged', 'died' or 'visit'"],
    ['SSN', MASKED_SSN_RE, () => true, 'a partly masked SSN'],
    ['SSN', SSN_LAST4_RE, () => true, "the last four digits of an SSN"],
    ['ID_NUMBER', SSN_RE, itinOk, 'ITIN (taxpayer number) format'],
    [(m) => idType(m.groups.k), ABBR_ID_RE, idOk, 'an ID number after its label (MRN, EIN, VIN ...)'],
    [(m) => idType(m.groups.k), WORD_ID_RE, idOk, "an ID number after its label ('account no.', 'passport', 'member ID' ...)"],
    ['ID_NUMBER', VIN_RE, vinOk, 'vehicle identification number with a valid check digit'],
    ['ID_NUMBER', NINO_RE, () => true, 'UK National Insurance number format'],
    ['ADDRESS', STREET_RE, () => true, 'a street address (number, street name, street type)', 'same'],
    ['ADDRESS', FR_STREET_RE, () => true, 'a street address (number, street type, name)', 'same'],
    ['ADDRESS', EU_STREET_RE, () => true, 'a street address (street type, name, number)', 'same'],
    ['ADDRESS', DE_STREET_RE, () => true, 'a street address (street name, number)', 'same'],
    ['ADDRESS', PO_BOX_RE, () => true, 'a PO box', 'same'],
    ['ADDRESS', CITY_STATE_ZIP_RE, () => true, "a city, state and ZIP code", 'same'],
    ['ADDRESS', ADDRESS_KV_RE, (v, m) => !m.groups.pre, "a value after 'address:'", 'same'],
    ['USERNAME', USER_KV_RE, (v) => !/^(?:id|null|none|anonymous|guest|system|root|admin|unknown|true|false)$/i.test(v), "a value after 'user='", true],
    ['PERSON', NAME_KV_RE, (v) => !/^(?:Null|None|Unknown|Test|Default|N\/A)$/.test(v), "a value after 'name='", true],
    ['PERSON', NAME_LABEL_RE, (v, m) => { const r = !(m.groups.pre && NOT_NAME_PRE.test(m.groups.pre)) && nameValue(v); return r && hasKnownName(r) && r; }, "a value after 'Name:'", true],
    ['PERSON', TITLE_NAME_RE, (v) => nameValue(v), "a name after 'Mr', 'Ms' or 'Dr'", true],
    ['PERSON', CUE_NAME_RE, (v, m) => { const r = nameValue(v); return r && (SELF_CUE_RE.test(m[0]) || hasKnownName(r)) && r; }, "a name after 'my name is', 'Dear' or 'patient'", true],
    ['PERSON', GREET_NAME_RE, (v) => FIRST_NAMES.has(v) && v, "a first name after 'Hi' or 'Thanks'", true],
    ['PERSON', FIRST_LAST_RE, (v) => nameValue(v, { needFirst: true, minWords: 2 }), 'a known first name and a surname', true],
    ['PERSON', LAST_FIRST_RE, (v) => { const [l, f] = v.split(/,\s+/); return LAST_NAMES.has(l) && FIRST_NAMES.has(f) && !isCommon(l) && v; }, "a surname, then a known first name ('Johnson, Sarah')", true]]) {
    for (const m of text.matchAll(re)) {
      let v = m.groups?.v ?? m.groups?.v2 ?? m[0];
      const a = m[0] === '' ? m.index : m.index + m[0].lastIndexOf(v);   // a lookahead match starts where its value does
      if (ok === 'context') { if (!PHONE_WORDS_RE.test(text.slice(Math.max(0, a - 40), a))) continue; }
      else { const r = ok(v, m); if (!r) continue; if (typeof r === 'string') v = r; }   // a string: the value, trimmed at its end
      const b = a + v.length, t = typeof type === 'function' ? type(m) : type;
      const hits = overlapping(a, b);
      if (!hits.length) { add({ type: t, start: a, end: b, scores: [1], rule: 'found', why }); continue; }
      if (soft === 'same') {   // grows a find of the same kind (an address the model found in part), never relabels another
        for (const s of hits) if (!s.custom && /ADDRESS|LOC/i.test(s.type) && !s.rule) { s.start = Math.min(s.start, a); s.end = Math.max(s.end, b); s.rule = 'confirmed'; s.why = why; s.scores = [1]; index(s); }
        continue;
      }
      if (soft) continue;   // a key hint never overrides what the model or a stronger rule found
      for (const s of hits) {
        if (s.rule) continue;   // an earlier, more specific rule already settled this one
        // A card, SSN, email or IP rule only relabels a find whose own label fails its check.
        if (['PHONE', 'CREDIT_CARD', 'SSN', 'EMAIL', 'IP_ADDRESS'].includes(t) && s.type !== t && validate({ type: s.type, text: text.slice(s.start, s.end) })?.ok !== false) continue;
        s.type = t; s.rule = 'confirmed'; s.why = why; s.scores = [1];
        if (exact) { s.start = a; s.end = b; } else { s.start = Math.min(s.start, a); s.end = Math.max(s.end, b); }
        index(s);
      }
    }
  }
  // A name the model found in part keeps its surname and first name: "Sarah" in
  // "Sarah Johnson\nEmail: ..." grows to "Sarah Johnson", "Johnson" grows back to "Sarah Johnson".
  growNames(text, spans, index);
  // Names the model missed but the text gives away: "Sarah Johnson" next to
  // sarah.johnson@..., and every other mention of a name already found.
  const addName = (a, b, why) => { if (!overlapping(a, b).length) add({ type: personType(), start: a, end: b, scores: [1], rule: 'found', why }); };
  const reEsc = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const wanted = new Map(), odd = new Set();   // "sarah johnson" -> why; names that aren't plain capitalized words
  const plainName = /^\p{Lu}[\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*){0,3}$/u;
  for (const e of spans.filter((x) => /EMAIL/i.test(x.type))) {
    const parts = text.slice(e.start, e.end).split('@')[0].split(/[._-]+/).filter((p) => /^\p{L}{2,}$/u.test(p));
    if (parts.length >= 2 && parts.length <= 3) { const k = parts.join(' ').toLowerCase(); if (!wanted.has(k)) wanted.set(k, 'the same name as in an email address'); }
  }
  for (const e of spans.filter((x) => /PERSON|NAME/i.test(x.type) && !x.rule && avg(x.scores) >= 0.5)) {
    const name = text.slice(e.start, e.end);
    if (name.length < 3 || !/^\p{Lu}/u.test(name)) continue;
    if (plainName.test(name)) { const k = name.split(/\s+/).join(' ').toLowerCase(); if (!wanted.has(k)) wanted.set(k, 'the same name found elsewhere in the text'); }
    else if (odd.size < 50) odd.add(name);
  }
  if (wanted.size) {
    // Every run of capitalized words, checked against the wanted names in one pass.
    for (const run of text.matchAll(/(?<![\p{L}\p{N}])\p{Lu}[\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*)*/gu)) {
      // "Johnson's" and "Johnson-" match "Johnson".
      const words = [...run[0].matchAll(/\S+/g)].map((w) => { const t = w[0].replace(/(?:['’]s)?['’-]*$/u, ''); return [run.index + w.index, run.index + w.index + t.length, t.toLowerCase()]; });
      for (let x = 0; x < words.length; x++) {
        for (let n = Math.min(4, words.length - x); n >= 1; n--) {
          const why = wanted.get(words.slice(x, x + n).map((w) => w[2]).join(' '));
          if (why) { addName(words[x][0], words[x + n - 1][1], why); x += n - 1; break; }
        }
      }
    }
  }
  for (const name of odd) for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${reEsc(name)}(?![\\p{L}\\p{N}])`, 'gu'))) addName(m.index, m.index + name.length, 'the same name found elsewhere in the text');
  // Your own rules win where they overlap what the model or the rules found.
  for (const c of ruleSpans(text, userRules)) {
    const hits = spans.filter((s) => s.start < c.end && s.end > c.start);
    if (hits.some((h) => h.custom)) continue;            // an earlier rule of yours already has it
    for (const h of hits) { c.start = Math.min(c.start, h.start); c.end = Math.max(c.end, h.end); spans.splice(spans.indexOf(h), 1); }
    spans.push({ type: c.type, start: c.start, end: c.end, scores: [1], rule: 'found', why: c.why, custom: true });
  }
  // Drop entities swallowed by a grown one, then build the results.
  const kept = [];
  for (const s of spans.sort((a, b) => a.start - b.start)) {
    const prev = kept[kept.length - 1];
    if (prev && s.start < prev.end) { prev.end = Math.max(prev.end, s.end); prev.scores.push(...s.scores); }
    else kept.push(s);
  }
  // "1600 Pennsylvania Ave NW, Washington" + "DC 20500" is one address.
  for (let i = kept.length - 1; i > 0; i--) {
    const a = kept[i - 1], b = kept[i];
    if (/ADDRESS|LOC/i.test(a.type) && /ADDRESS|LOC/i.test(b.type) && /^[ ,]{1,3}$/.test(text.slice(a.end, b.start))) {
      a.end = b.end; a.scores.push(...b.scores); kept.splice(i, 1);
    }
  }
  for (let i = kept.length - 1; i >= 0; i--) {
    const s = kept[i];
    // A secret or username grown over its key ("password=hunter2") keeps only the value.
    const kv = /^[A-Za-z_][\w.-]{0,40}["']?\s*[:=](?!\/\/)\s*["']?(?=\S)/.exec(text.slice(s.start, s.end));
    if (kv && /PASSWORD|SECRET|API|USER|TOKEN/i.test(s.type) && s.end - s.start > kv[0].length + 2) s.start += kv[0].length;
    while (s.end > s.start && /["'`]/.test(text[s.end - 1]) && !/["'`]/.test(text[s.start])) s.end--;
    // Model guesses that are too short to be personal data ("Q3", "B", "12").
    const t = text.slice(s.start, s.end);
    if (!s.rule && /ADDRESS|LOC/i.test(s.type) && (t.length <= 3 || /^(?:Q[1-4]|[A-Z]?\d{1,3}[A-Z]?)$/i.test(t))) kept.splice(i, 1);
  }
  return kept.map((s) => {
    const span = { type: s.type, start: s.start, end: s.end, text: text.slice(s.start, s.end), score: s.scores.reduce((a, b) => a + b, 0) / s.scores.length, rule: s.rule === 'found', sure: !!s.rule };
    span.check = s.why ? { ok: true, msg: s.rule === 'found' ? `✓ Caught by a rule (${s.why})` : `✓ ${s.why[0].toUpperCase()}${s.why.slice(1)}` }
      : s.rule === 'found' ? { ok: true, msg: `✓ Caught by the area code rule (${s.area} is a real area code)` }
      : s.rule === 'confirmed' ? { ok: true, msg: `✓ ${s.area} is a real area code` } : validate(span);
    return span;
  }).filter((sp) => !isAllowed(sp.text, userRules));
}

let fakeSeed = '';
const hash = (str) => { let h = 2166136261; for (const c of fakeSeed + str) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const pick = (arr, h) => arr[h % arr.length];
const FAKE_FIRST = ['Alex', 'Jordan', 'Taylor', 'Morgan', 'Casey', 'Riley', 'Jamie', 'Avery', 'Quinn', 'Rowan', 'Drew', 'Skyler',
  'Harper', 'Elliot', 'Reese', 'Parker', 'Sage', 'Logan', 'Emerson', 'Hayden', 'Kendall', 'Blake', 'Cameron', 'Dakota',
  'Finley', 'Jesse', 'Kai', 'Marlowe', 'Noel', 'Oakley', 'Peyton', 'Remy', 'Sasha', 'Tatum', 'Wren', 'Ari',
  'Ellis', 'Frankie', 'Greer', 'Indy', 'Jules', 'Lane', 'Micah', 'Nico', 'Phoenix', 'Robin', 'Shay', 'Toby'];
const FAKE_LAST = ['Rivera', 'Brooks', 'Hayes', 'Bennett', 'Foster', 'Reed', 'Parker', 'Ellis', 'Morgan', 'Price', 'Shaw', 'Lane',
  'Carter', 'Delgado', 'Fischer', 'Garrison', 'Holloway', 'Ibarra', 'Jensen', 'Kowalski', 'Lindqvist', 'Mercer', 'Navarro', 'Okafor',
  'Pennington', 'Quintero', 'Rasmussen', 'Sandoval', 'Thornton', 'Underwood', 'Vasquez', 'Whitaker', 'Yamada', 'Zimmerman', 'Abbott', 'Calloway',
  'Donovan', 'Esposito', 'Fairbanks', 'Gallagher', 'Hendricks', 'Iverson', 'Keller', 'Lowell', 'Montague', 'Nakamura', 'Ostrowski', 'Prescott'];
const STREETS = ['Maple', 'Cedar', 'Willow', 'Harbor', 'Juniper', 'Lakeview', 'Sycamore', 'Birch', 'Orchard', 'Highland', 'Meadow', 'Ridge', 'Aspen', 'Chestnut', 'Linden', 'Magnolia'];
const SUFFIX = ['Street', 'Avenue', 'Road', 'Lane', 'Drive', 'Court', 'Way', 'Place'];
const CITIES = ['Springfield', 'Riverton', 'Fairview', 'Lakewood', 'Georgetown', 'Ashford', 'Brookside', 'Clearwater', 'Kingsport', 'Millbrook'];
const TEST_CARDS = ['4111 1111 1111 1111', '5500 0000 0000 0004', '3782 822463 10005', '6011 1111 1111 1117', '4012 8888 8888 1881', '5105 1051 0510 5100', '3714 496353 98431', '6011 0009 9013 9424'];
// Put new digits into the old number's shape, so "(415) 555-0198" stays "(xxx) xxx-xxxx".
const intoShape = (shape, digits) => { let i = 0; return shape.replace(/\d/g, () => digits[i++] ?? '0'); };
function fakeFor(s) {
  const t = s.type.toUpperCase(), h = hash(t + '|' + s.text);
  const first = pick(FAKE_FIRST, h), last = pick(FAKE_LAST, h >>> 8);
  if (/USER/.test(t)) return `${first}${last}${h % 100}`.toLowerCase();
  if (/PERSON|NAME|PER$/.test(t)) return s.text.trim().includes(' ') ? `${first} ${last}` : first;
  if (/EMAIL/.test(t)) return `${first}.${last}@example.com`.toLowerCase();
  if (/PHONE/.test(t)) {
    // 555-0100..0199 are reserved for fiction in the US and Canada.
    const d = s.text.replace(/\D/g, ''), tail = `555${'01' + String(h % 100).padStart(2, '0')}`;
    const area = String(200 + (h >>> 5) % 700).replace(/^(\d)(\d)/, (m, a, b) => `${a}${b === '1' ? '2' : b}`);
    if (d.length === 10) return intoShape(s.text, area + tail);
    if (d.length === 11 && d[0] === '1') return intoShape(s.text, '1' + area + tail);
    let k = h; return s.text.replace(/\d/g, (c, i) => (i < 3 && s.text.trim().startsWith('+') ? c : String((k = Math.imul(k ^ 7, 16777619) >>> 0) % 10)));
  }
  if (/SSN/.test(t)) return intoShape(s.text.replace(/\D/g, '').length === 9 ? s.text : '000-00-0000', `9${String(h % 100).padStart(2, '0')}${String((h >>> 7) % 90 + 10)}${String((h >>> 3) % 9000 + 1000)}`); // SSNs never start with 9
  if (/CARD|CREDIT/.test(t)) { // public test card numbers, same length and layout as the real one
    const digits = s.text.replace(/\D/g, '');
    const all = TEST_CARDS.filter((x) => x.replace(/\D/g, '') !== digits), same = all.filter((x) => x.replace(/\D/g, '').length === digits.length);
    const pickd = pick(same.length ? same : all, h), fd = pickd.replace(/\D/g, '');
    if (fd.length === digits.length) { let i = 0; return s.text.replace(/\d/g, () => fd[i++]); }
    return /^\d+$/.test(s.text.trim()) ? fd : s.text.includes('-') ? pickd.replace(/ /g, '-') : pickd;
  }
  if (/IP/.test(t)) return s.text.includes(':') ? `2001:db8::${(h % 65535).toString(16)}` : `203.0.113.${h % 254 + 1}`;  // documentation-only ranges
  if (/MAC/.test(t)) return `00:00:5e:00:53:${(h % 256).toString(16).padStart(2, '0')}`.replace(/:/g, s.text.includes('-') ? '-' : ':'); // documentation-only range
  if (/IBAN/.test(t)) return pick(['GB82 WEST 1234 5698 7654 32', 'DE89 3704 0044 0532 0130 00', 'FR14 2004 1010 0505 0001 3M02 606']
    .filter((x) => x.replace(/\s/g, '') !== s.text.replace(/\s/g, '')), h); // published example IBANs
  if (/PASSPORT/.test(t)) return `X${String(h % 1e8).padStart(8, '0')}`;
  if (/DRIVER|LICEN/.test(t)) return `D${String(h % 1e7).padStart(7, '0')}`;
  if (/DATE|DOB|BIRTH/.test(t)) {
    // Keep the format: 04/12/1985 -> 09/23/1971, 1985-04-12 -> 1971-09-23, March 3, 1990 -> July 19, 1968.
    const y = 1950 + h % 50, mo = 1 + (h >>> 4) % 12, dd = 1 + (h >>> 9) % 28, p2 = (n) => String(n).padStart(2, '0');
    const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    let m;
    if ((m = /^(\d{4})([/.-])(\d{1,2})\2(\d{1,2})$/.exec(s.text))) return `${y}${m[2]}${p2(mo)}${m[2]}${p2(dd)}`;
    if ((m = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{2}|\d{4})$/.exec(s.text))) return `${p2(+m[1] > 12 ? dd : mo)}${m[2]}${p2(+m[1] > 12 ? mo : dd)}${m[2]}${m[4].length === 2 ? String(y).slice(2) : y}`;
    if (/[A-Za-z]/.test(s.text)) return /^\d/.test(s.text) ? `${dd} ${MONTHS[mo - 1]} ${y}` : `${MONTHS[mo - 1]} ${dd}, ${y}`;
    return `${p2(mo)}/${p2(dd)}/${y}`;
  }
  if (/PASSWORD/.test(t)) return '••••••••';
  if (/PRIVATE_KEY/.test(t)) return '-----BEGIN PRIVATE KEY-----\n(removed)\n-----END PRIVATE KEY-----';
  if (/PROFILE|URL/.test(t)) return `https://example.com/@${first}${last}`.toLowerCase();
  if (/ID_NUMBER/.test(t)) { let k = h; return s.text.replace(/\d/g, () => String((k = Math.imul(k ^ 9, 16777619) >>> 0) % 10)); }
  if (/ADDRESS|LOC/.test(t)) {
    const street = `${h % 9000 + 100} ${pick(STREETS, h >>> 3)} ${pick(SUFFIX, h >>> 7)}`;
    if (/\d/.test(s.text) || /\b(st|street|ave|avenue|rd|road|lane|ln|dr|drive|way|blvd)\b/i.test(s.text)) {
      // Keep the extra parts the original had: ", City", ", ST 12345".
      const parts = s.text.split(/,\s*/);
      const rest = parts.slice(1).map((p, i) => (/\d{5}/.test(p) ? p.replace(/[A-Z]{2}/, 'ZZ').replace(/\d{5}(-\d{4})?/, String(10000 + h % 89999)) : i === 0 ? pick(CITIES, h >>> 11) : p.replace(/\p{L}+/gu, () => pick(CITIES, h >>> 13))));
      return [street, ...rest].join(', ');
    }
    return pick(CITIES, h >>> 11);   // a place name on its own ("Denver") becomes another place name
  }
  if (/API/.test(t)) return `sk_example_${(h.toString(16) + (h >>> 5).toString(16)).padEnd(16, '0')}`;
  // Anything else keeps its shape: digits become other digits, letters other letters.
  let k = h;
  return s.text.replace(/[A-Za-z0-9]/g, (c) => {
    k = Math.imul(k ^ c.charCodeAt(0), 16777619) >>> 0;
    if (/\d/.test(c)) return String(k % 10);
    const l = String.fromCharCode(97 + (k % 26));
    return c === c.toUpperCase() ? l.toUpperCase() : l;
  });
}

// A stand-in email for a person's real email, in the same pattern (maria.lopez,
// lopez_maria, mlopez, marial), built from that person's stand-in name. null if the
// address doesn't look like it is made from the name.
function emailLike(email, realName, fakeName) {
  const local = email.split('@')[0].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), L = local.replace(/[^a-z]/g, ''), sep = local.match(/[._-]/)?.[0] ?? '';
  const parts = (n) => n.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').trim().split(/\s+/);
  const rp = parts(realName), fp = parts(fakeName);
  const [a, b, fa, fb] = [rp[0], rp[rp.length - 1], fp[0], fp[fp.length - 1]];
  if (!a || !b || a === b || !fa || !fb) return null;
  let fl = null;
  if (a.length > 2 && b.length > 2 && L.includes(a) && L.includes(b)) fl = L.indexOf(a) <= L.indexOf(b) ? fa + sep + fb : fb + sep + fa;
  else if (b.length > 2 && (L === a[0] + b)) fl = fa[0] + (local.replace(/\d+$/, '').length > L.length ? sep : '') + fb;
  else if (a.length > 2 && L === a + b[0]) fl = fa + fb[0];
  else if (a.length > 2 && L === a) fl = fa;
  return fl && `${fl}@example.com`;
}

// A stand-in that no other real value in `used` (fake -> real) already has, so two
// different people never collapse into one fake person.
function fakeUnique(s, used) {
  for (let salt = 0; salt < 60; salt++) {
    const f = fakeFor(salt ? { type: s.type, text: `${s.text}#${salt}` } : s);
    const owner = used.get(f);
    if ((owner === undefined || owner === s.text) && f !== s.text) { used.set(f, s.text); return f; }
  }
  return fakeFor(s);
}
const setFakeSeed = (seed) => { fakeSeed = seed ? `${seed}|` : ''; };

// ---------- public API ----------
const isReady = () => !!model;

// Rules only, synchronous: for places that must decide right away (a paste handler).
function detectRules(text) {
  if (!text.trim()) return [];
  return mergeSpans(text, []).filter((s) => !(s.check && !s.check.ok));
}

// Every find with its score and check, before the confidence and check filters
// (Redact me shows the unsure ones too). fast: rules only.
async function detectAll(text, { fast = false, onProgress } = {}) {
  if (!text.trim()) return [];
  return (!fast && model) ? classify(text, onProgress) : mergeSpans(text, []);
}
// Rules already read by parseRule (the rules panel hands these over).
function setParsedRules(rules) { userRules = rules; }

// Every kind of personal data the detector finds, the same in every tool and in
// scrubpii (scrubpii.ENTITY_TYPES). tests/fixtures/all-pii.json has one of each.
const ENTITY_TYPES = ['PERSON', 'EMAIL', 'PHONE', 'ADDRESS', 'SSN', 'DATE_OF_BIRTH', 'DATE', 'CREDIT_CARD', 'IBAN', 'ACCOUNT',
  'ID_NUMBER', 'PASSPORT', 'DRIVER_LICENSE', 'IP_ADDRESS', 'MAC_ADDRESS', 'USERNAME', 'PASSWORD', 'API_KEY', 'PRIVATE_KEY', 'PROFILE_URL'];

// Load the model once per page. onProgress(fraction, loadedMB, totalMB).
let loading;
function load(onProgress = () => {}) {
  if (loading) return loading;
  const files = {};
  const progress_callback = (p) => {
    if (p.status === 'progress' && p.total) {
      files[p.file] = [p.loaded, p.total];
      const [l, t] = Object.values(files).reduce((s, [x, y]) => [s[0] + x, s[1] + y], [0, 0]);
      onProgress(l / t, l / 1e6, t / 1e6);
    }
  };
  loading = (async () => {
    const { AutoTokenizer, AutoModelForTokenClassification, env, Tensor: T } = await import(TF_URL);
    Tensor = T;
    env.allowRemoteModels = false;
    env.allowLocalModels = true;
    env.localModelPath = TF_MODELS;
    tokenizer = await AutoTokenizer.from_pretrained(MODEL_ID, { progress_callback });
    model = await AutoModelForTokenClassification.from_pretrained(MODEL_ID, { dtype: 'q8', device: 'wasm', progress_callback });
    id2label = model.config.id2label;
    id2labelTypes = {};
    for (const l of Object.values(id2label)) if (l !== 'O') id2labelTypes[l.replace(/^[BIESLU]-/, '')] = true;
  })().catch((e) => { loading = null; throw e; });   // a failed download can be retried
  return loading;
}

// Plain-English rules ("hide employee IDs like EMP-####"), one per line.
function setRules(lines) {
  const read = [], errors = [];
  for (const line of lines.map((l) => l.trim()).filter(Boolean)) {
    try { read.push(parseRule(line)); } catch (e) { errors.push({ line, error: e.message }); }
  }
  userRules = read;
  return { rules: read, errors };
}

// Find personal data. With the model loaded (and fast !== true) the model reads
// the text and the rules check it; otherwise only the rules run, which is
// instant and still finds every type in ENTITY_TYPES: names (known first names,
// "Name:", "Dear", "Mr"), street addresses, personal dates, SSNs, IDs and the rest.
//
// recall: true is for de-identification, where a miss costs more than an extra
// redaction: the model's less sure finds count (from 25% instead of 50%), and a
// find it is at least 50% sure of is kept even when its format check fails.
async function detect(text, { fast = false, threshold, recall = false, onProgress } = {}) {
  if (!text.trim()) return [];
  const min = threshold ?? (recall ? 0.25 : 0.5);
  const spans = (!fast && model) ? await classify(text, onProgress) : mergeSpans(text, []);
  return spans.filter((s) => (s.sure || s.score >= min) && !(s.check && !s.check.ok && !(recall && s.score >= 0.5)));
}

// Replace each span. how: 'label' -> [EMAIL], 'mask' -> ████, 'fake' -> a
// realistic stand-in, 'token' -> <EMAIL_1> (reversible with the returned key).
//
// Text that already looks like a placeholder (a literal "<EMAIL_1>", "[email_1]" or
// bare EMAIL_1 the user wrote) comes back from restore() exactly as written: new
// placeholders skip its number, and one this key already gives a value to becomes
// a placeholder of its own (<TEXT_1>), whose value is the literal text.
const TOKEN_LIKE = /\b([A-Za-z]+(?:_[A-Za-z]+)*)_(\d+)\b/g;
function apply(text, spans, how = 'label', key = new Map()) {
  const counts = {};
  for (const tok of key.keys()) { const m = /^<([A-Z_]+)_(\d+)>$/.exec(tok); if (m) counts[m[1]] = Math.max(counts[m[1]] || 0, +m[2]); }
  if (how === 'token') spans = guardLiterals(text, spans, key, counts);
  const byValue = new Map([...key].map(([tok, v]) => [v, tok]));
  let out = '', pos = 0;
  for (const s of spans) {
    let rep;
    if (how === 'token') {
      rep = byValue.get(s.text);
      if (!rep) { const n = tokName(s.type); counts[n] = (counts[n] || 0) + 1; rep = `<${n}_${counts[n]}>`; byValue.set(s.text, rep); key.set(rep, s.text); }
    } else if (how === 'fake') rep = fakeFor(s);
    else if (how === 'mask') rep = '█'.repeat(s.text.length);
    else rep = `[${typeInfo(s.type).name.toUpperCase()}]`;
    out += text.slice(pos, s.start) + rep; pos = s.end;
  }
  return { text: out + text.slice(pos), key };
}

function guardLiterals(text, spans, key, counts) {
  const literal = [];
  let pos = 0;
  const gaps = [...spans.map((s) => { const g = [pos, s.start]; pos = s.end; return g; }), [pos, text.length]];
  for (const [a, b] of gaps) {
    for (const m of text.slice(a, b).matchAll(TOKEN_LIKE)) {
      const name = m[1].toUpperCase(), tok = `<${name}_${m[2]}>`;
      if (key.has(tok) && key.get(tok) !== m[0]) literal.push({ type: 'TEXT', text: m[0], start: a + m.index, end: a + m.index + m[0].length, sure: true });
      else counts[name] = Math.max(counts[name] || 0, +m[2]);
    }
  }
  return literal.length ? [...spans, ...literal].sort((x, y) => x.start - y.start) : spans;
}

// Put real values back where tokens are. Also copes with tokens an AI model
// re-spaced or re-cased, like "< name_1 >" or "[NAME_1]".
function restore(text, key) {
  const norm = new Map([...key].map(([tok, v]) => [tok.replace(/[<>]/g, '').toUpperCase(), v]));
  return text.replace(/[<\[]\s*([A-Za-z_]+_\d+)\s*[>\]]/g, (m, t) => norm.get(t.toUpperCase()) ?? m);
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

globalThis.PasteGuard = { detectRules, apply, typeInfo };
})();
