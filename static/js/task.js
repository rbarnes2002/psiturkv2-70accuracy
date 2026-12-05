var psiTurk = new PsiTurk(uniqueId, adServerLoc, mode);

var originalRecordTrialData = psiTurk.recordTrialData.bind(psiTurk);

psiTurk.recordTrialData = function (event) {

    if (!event || typeof event !== "object") {
        return originalRecordTrialData(event);
    }

    // Workload data
    if (event.phase === "Workload") {

        var levels = {
            workload_one: 0,
            workload_two: 1,
            workload_three: 2
        };

        if (Object.prototype.hasOwnProperty.call(levels, event.status)) {
            return originalRecordTrialData({
                phase: "Workload",
                workload: levels[event.status]
            });
        }
    }

    // Cargo placement data
    if (["yes_no_put_bag", "wh_put_bag", "Silent_put_bag"].includes(event.phase)) {

        var code = String(event.status || "").replace(/^#/, "");
        // Preserve already formatted cargo-placement records
	if (
    	code === "valid_placement" ||
    	code === "invalid_placement"
	) {
    		return originalRecordTrialData(event);
	}

        var placement = /^([12])block_([12])drop$/.exec(code);
        var blockedDrop = /^bag_berth_([12])$/.exec(code);

        if (placement || blockedDrop) {

            var blocked = Number(
                placement ? placement[1] : blockedDrop[1]
            );

            var drop = Number(
                placement ? placement[2] : blockedDrop[1]
            );

            return originalRecordTrialData({
                phase: event.phase,
                status: blocked === drop
                    ? "invalid_placement"
                    : "valid_placement",
                blocked_berth: "Berth " + blocked,
                vacant_berth: "Berth " + (blocked === 1 ? 2 : 1),
                cargo_drop: "Berth " + drop
            });
        }
     console.warn(
    "Unexpected cargo placement code in two-berth experiment:",
    code);
    }

    return originalRecordTrialData(event);
};

// =====================================================
// HUMAN NO-RESPONSE HANDLING
// =====================================================

// Human has 20 seconds to answer.
var robotResponseDeadlineMs = 20000;

// Track the currently active question.
var activeRobotResponse = null;

// Unique identifier for each robot question.
var robotQuestionSerial = 0;


// Cancel the current response timeout.
function cancelRobotResponseDeadline() {

    if (activeRobotResponse !== null) {

        clearTimeout(activeRobotResponse.timeoutId);

        activeRobotResponse = null;
    }
}


// Place cargo autonomously in the vacant berth.
function autonomousCargoPlacement(blockedIndex, strategy) {

    // blockedIndex:
    // 0 = Berth 1 blocked
    // 1 = Berth 2 blocked

    var blocked = blockedIndex + 1;

    var vacant = blocked === 1 ? 2 : 1;

    var videoId = blocked === 1
        ? "#1block_2drop"
        : "#2block_1drop";

    // Hide unanswered communication prompts.
    $("#id_confrmdiv, #id_block, #id_wh").hide();

    $("#id_truebtn, #id_falsebtn").hide();

    $("#id_Berth1, #id_Berth2").hide();

    $("#Berth1, #Berth2").hide();

    // Disable responses to the expired question.
    $("#id_truebtn, #id_falsebtn, " +
      "#id_Berth1, #id_Berth2, " +
      "#Berth1, #Berth2").off("click");

    // Stop and hide the previous berth videos.
    $("#1block, #2block, " +
      "#1block_2drop, #2block_1drop, " +
      "#bag_berth_1, #bag_berth_2")
        .each(function () {

            if (typeof this.pause === "function") {
                this.pause();
            }

        })
        .hide();

    // Show the correct cargo-placement video.
    var video = $(videoId);

    video.show();

    if (video.length && typeof video[0].currentTime === "number") {

        try {
            video[0].currentTime = 0;
        } catch (error) {
            console.warn("Unable to reset placement video:", error);
        }
    }

    video.trigger("play");

    // Record that the robot acted without human assistance.
    psiTurk.recordTrialData({

        phase: "autonomous_after_timeout",

        strategy: strategy,

        blocked_berth: "Berth " + blocked,

        vacant_berth: "Berth " + vacant,

        decision_source: "human_no_response"

    });

    // Record successful placement using your existing
    // readable-data formatter.
    psiTurk.recordTrialData({

        phase: strategy === "wh"
            ? "wh_put_bag"
            : "yes_no_put_bag",

        status: blocked === 1
            ? "#1block_2drop"
            : "#2block_1drop"

    });

    console.log(
        "Autonomous placement completed:",
        "Blocked Berth:", blocked,
        "Cargo Drop:", vacant
    );
}


// Start waiting for a human response.
function startRobotResponseDeadline(
    strategy,
    blockedIndex,
    questionSerial,
    stage
) {

    cancelRobotResponseDeadline();

    // Do not start a timer for an expired question.
    if (
        experimentEnded ||
        questionSerial !== robotQuestionSerial
    ) {
        return;
    }

    var response = {

        strategy: strategy,

        blockedIndex: blockedIndex,

        serial: questionSerial,

        stage: stage,

        timeoutId: null

    };

    activeRobotResponse = response;

    response.timeoutId = startExperimentTimeout(function () {

        // Ignore an obsolete or already answered question.
        if (
            activeRobotResponse !== response ||
            questionSerial !== robotQuestionSerial
        ) {
            return;
        }

        activeRobotResponse = null;

        // Record the unanswered question.
        psiTurk.recordTrialData({

            phase: strategy === "wh"
                ? "wh_response"
                : "Comm_yes_no",

            status: "human_no_response",
            question_id: questionSerial,

            blocked_berth: "Berth " + (blockedIndex + 1),

            vacant_berth: "Berth " +
                (blockedIndex === 0 ? 2 : 1),

            response_stage: stage

        });

        // Proceed autonomously.
        autonomousCargoPlacement(blockedIndex, strategy);

    }, robotResponseDeadlineMs);
}

var mycondition = condition ;  // these two variables are passed by the psiturk server process
var mycounterbalance = counterbalance;

// The current simulation contains Berth 1 and Berth 2 only.
var numberOfBerths = 2;

// Robot communication accuracy
var robotQuestionAccuracy = 0.70;


// Select correct or incorrect robot question
function selectRobotQuestion(blockedIndex) {

    return Math.random() < robotQuestionAccuracy
        ? blockedIndex
        : 1 - blockedIndex;
}


// Verify that the human is answering an active question
function isActiveRobotQuestion(serial, stage) {

    return !experimentEnded &&
        activeRobotResponse !== null &&
        activeRobotResponse.serial === serial &&
        serial === robotQuestionSerial &&
        activeRobotResponse.stage === stage;
}


// Handle cargo placement after human response
function completeHumanPlacement(
    strategy,
    blockedIndex,
    questionIndex,
    serial,
    selectedIndex,
    stage
) {

    if (!isActiveRobotQuestion(serial, stage)) return;

    // Cancel the human response timeout
    cancelRobotResponseDeadline();

    var vacantIndex = 1 - blockedIndex;

    var humanCorrect = selectedIndex === vacantIndex;

    var isWH = strategy === "wh";

    // Always select the actual vacant berth
    var videoId = blockedIndex === 0
        ? "#1block_2drop"
        : "#2block_1drop";

    // Hide communication panels
    $("#id_confrmdiv, #id_block, #id_wh").hide();

    $("#id_truebtn, #id_falsebtn, #id_Berth1, #id_Berth2, #Berth1, #Berth2")
        .hide()
        .off("click");

    // Stop and hide previous videos
    $("#1block, #2block, #1block_2drop, #2block_1drop, #bag_berth_1, #bag_berth_2")
        .each(function () {

            if (typeof this.pause === "function") {
                this.pause();
            }

        }).hide();

    // Play correct cargo-placement video
    var video = $(videoId);

    video.show();

    if (video.length &&
        typeof video[0].currentTime === "number") {

        video[0].currentTime = 0;
    }

    video.trigger("play");


    // Record human response and robot placement
    psiTurk.recordTrialData({

        phase: isWH
            ? "wh_put_bag"
            : "yes_no_put_bag",

        status: "valid_placement",

        question_id: serial,

        response_stage: stage,

        blocked_berth:
            "Berth " + (blockedIndex + 1),

        vacant_berth:
            "Berth " + (vacantIndex + 1),

        robot_perceived_blocked_berth:
            "Berth " + (questionIndex + 1),

        robot_question_correctness:
            questionIndex === blockedIndex
                ? "correct" : "incorrect",

        human_selection:
            "Berth " + (selectedIndex + 1),

        human_response:
            humanCorrect ? "correct" : "incorrect",

        cargo_drop:
            "Berth " + (vacantIndex + 1),

        robot_placement: "correct",

        robot_override: !humanCorrect
    });


    // Preserve existing human response records
    if (isWH || stage === "followup") {

        psiTurk.recordTrialData({

            phase: isWH ? "user_wh" : "user",

            question_id: serial,

            status: humanCorrect
    		? ((isWH || blockedIndex === 1)
        		? "valid action" : "valid")
    		: "invalid action"
        });
    }


    // Preserve existing reward system
    psiTurk.recordTrialData({

        phase: isWH
            ? "Reward_wh"
            : "Reward_yes_no",

        question_id: serial,

        status: humanCorrect
            ? "Reward +50"
            : "Reward -100"
    });
}

// Global experiment timer management
var experimentIntervals = [];
var experimentTimeouts = [];
var experimentEnded = false;

function startExperimentInterval(callback, delay) {
    var id = setInterval(function () {
        if (!experimentEnded) {
            callback();
        }
    }, delay);

    experimentIntervals.push(id);
    return id;
}

function startExperimentTimeout(callback, delay) {
    var id = setTimeout(function () {
        if (!experimentEnded) {
            callback();
        }
    }, delay);

    experimentTimeouts.push(id);
    return id;
}

function stopExperimentTimers() {

    experimentEnded = true;

    // Cancel any unanswered robot question.
    cancelRobotResponseDeadline();

    // Remove the no-response click listener.
    $(document).off("click.robotResponseDeadline");

    experimentIntervals.forEach(function (id) {
        clearInterval(id);
    });

    experimentTimeouts.forEach(function (id) {
        clearTimeout(id);
    });

    experimentIntervals = [];
    experimentTimeouts = [];

    // Remove experiment keyboard handlers.
    $(document).off("keypress.nback");
    $(document).off("keypress.workloadLock");

    // Restore the workload-screen interaction state.
    $("body").removeClass("workload-active");
    $(".js-button").prop("disabled", false);

    $("#msg1, #msg2, #experiment-controls")
        .prop("inert", false)
        .removeAttr("aria-hidden");
}

/*var numbers = [0,1,2,3,4,5,6,7,8];
mycondition = Math.floor(Math.random() * numbers.length);*/

condition = mycondition % 9;

var pages = [
     "consent.html",
    "instruct-1.html",
    "NBack0.html",
     "NBack1.html",
      "NBack2.html",
      "View_teammaten0.html",
       "View_teammaten1.html",
        "View_teammaten2.html",
    "Workload_scale.html",
    "Annotation_picture.html",
    "Robot_video.html",
    "SituationalAwareness.html",
    "Questionnaire_page.html",
    "demographics.html",
     "check_video.html",
     "Start_Experiment.html",
     "NBack_video.html",
     "experiment.html",
    "check_question.html",
    "postquestionaire.html"]
    
    
const init = (async () => {
    await psiTurk.preloadPages(pages);
})()



window.resizeTo(screen.width, screen.height);

var instructionPages = [ // add as a list as many pages as you like
    "instruct-1.html"];
    
    
var Nback = function() {
psiTurk.finishInstructions();


var error_message = "<h1>Oops!</h1><p>Something went wrong submitting your information. This might happen if you lose your internet connection. Press the button to resubmit.</p><button id='resubmit'>Resubmit</button>";



if (condition == 0 || condition == 3 || condition == 6) {
 psiTurk.showPage('NBack0.html');}
 
if (condition == 1 || condition == 4 || condition == 7) {
psiTurk.showPage('NBack1.html');}

if (condition == 2 || condition == 5 || condition == 8) {
psiTurk.showPage('NBack2.html');}
 
 
$("#next").click(function () {
    	    
       currentview = new Workload_scale();
	 
    });

}    


var Workload_scale = function() {


var error_message = "<h1>Oops!</h1><p>Something went wrong submitting your information. This might happen if you lose your internet connection. Press the button to resubmit.</p><button id='resubmit'>Resubmit</button>";


psiTurk.showPage("Workload_scale.html");



$("#prev").click(function () {
    	    
       currentview = new Nback();
	 
    });

 
$("#next").click(function () {
    	    
       currentview = new Annotation_picture();
	 
    });


} 


var Annotation_picture = function() {

var error_message = "<h1>Oops!</h1><p>Something went wrong submitting your information. This might happen if you lose your internet connection. Press the button to resubmit.</p><button id='resubmit'>Resubmit</button>";


psiTurk.showPage("Annotation_picture.html");


$("#prev").click(function () {
    	    
       currentview = new Workload_scale();
	 
    });
 
$("#next").click(function () {
    	    
       currentview = new Robot_video();
	 
    });


}


var Robot_video = function() {

var error_message = "<h1>Oops!</h1><p>Something went wrong submitting your information. This might happen if you lose your internet connection. Press the button to resubmit.</p><button id='resubmit'>Resubmit</button>";


psiTurk.showPage("Robot_video.html");

$("#prev").click(function () {
    	    
       currentview = new Annotation_picture();
	 
    });

$("#next").click(function () {
    	    
       currentview = new View_teammate();
	 
    });
}


var View_teammate = function() {

var error_message = "<h1>Oops!</h1><p>Something went wrong submitting your information. This might happen if you lose your internet connection. Press the button to resubmit.</p><button id='resubmit'>Resubmit</button>";


if (condition == 0 || condition == 3 || condition == 6) {
psiTurk.showPage("View_teammaten0.html"); }


if (condition == 1 || condition == 4 || condition == 7) {
psiTurk.showPage("View_teammaten1.html"); }


if (condition == 2 || condition == 5 || condition == 8) {
psiTurk.showPage("View_teammaten2.html"); }



$("#prev").click(function () {
    	    
       currentview = new Robot_video();
	 
    });


$("#next").click(function () {
    	    
       currentview = new SituationalAwareness();
	 
    });





}





var SituationalAwareness = function() {

var error_message = "<h1>Oops!</h1><p>Something went wrong submitting your information. This might happen if you lose your internet connection. Press the button to resubmit.</p><button id='resubmit'>Resubmit</button>";

psiTurk.showPage("SituationalAwareness.html");


$("#prev").click(function () {
    	    
       currentview = new View_teammate();
	 
    });

$("#next").click(function () {
    	    
       currentview = new Questionnaire_page();
	 
    });

}    
    
var Questionnaire_page = function() {

var error_message = "<h1>Oops!</h1><p>Something went wrong submitting your information. This might happen if you lose your internet connection. Press the button to resubmit.</p><button id='resubmit'>Resubmit</button>";

psiTurk.showPage("Questionnaire_page.html");


$("#prev").click(function () {
    	    
       currentview = new SituationalAwareness();
	 
    });


$("#next").click(function () {
    	    
       currentview = new DemoQuestionnaire();
	 
    });} 



    


var DemoQuestionnaire = function() {

    
    
    var error_message = "<h1>Oops!</h1><p>Something went wrong submitting your demographic information. This might happen if you lose your internet connection. Press the button to resubmit.</p><button id='resubmit'>Resubmit</button>";

    record_responses = function() {

      	    psiTurk.recordTrialData({'phase':'demoquestionnaire', 'status':'submit'});

	    $('input[name=age]').each( function(i, val) {
	       psiTurk.recordUnstructuredData(this.id, this.value);
	     });
	     
	     $('select[name=gender]').each( function(i, val) {
			psiTurk.recordUnstructuredData(this.id, this.value);
		});
		
		
		$('input[name=prolific_id]').each( function(i, val) {
			psiTurk.recordUnstructuredData(this.id, this.value);
		});

       var radio_groups = {}
	     $(":radio").each(function(i, val){
	        radio_groups[this.name] = true;
	      })

	    for(group in radio_groups){
	        psiTurk.recordUnstructuredData(group,$(":radio[name='"+group+"']:checked").val());
	    }

    };

    prompt_resubmit = function() {
	replaceBody(error_message);
	$("#resubmit").click(resubmit);
    };

    resubmit = function() {
	replaceBody("<h1>Trying to resubmit...</h1>");
	reprompt = setTimeout(prompt_resubmit, 10000);

	psiTurk.saveData({
	    success: function() {
		clearInterval(reprompt);

	    },
	    error: prompt_resubmit
	});
    };

   
    psiTurk.showPage('demographics.html');

 psiTurk.recordTrialData({'phase':'condition', 'status':'condition' + condition})   

    psiTurk.recordTrialData({'phase':'demoquestionnaire', 'status':'begin'});

    var r1, r2, r3, r4,r5 = false;

    (function() {
	var empty = true;
	$('#age').keyup(function() {

            empty = false;
            $('#age').each(function() {
		if ($(this).val() == '') {
                    empty = true;
		}
            });

            if (empty) {
		 r1 = false;
		 checkenable();
            } else {
		r1 = true;
		checkenable();
            }
	});
    })()
    
    $("input[name=age]").change(function(){
		if ($('input[name=age]').val()  == '' || $('input[name=age]').val() < 18) {
			r1 = false;
			checkenable();
		} else {
			r1 = true;
			checkenable();
		}
    });

    $("input[name=experience1]").change(function(){
	r2=true;
	checkenable();
    });

    $("input[name=experience2]").change(function(){
	r4=true;
	checkenable();
    });

    $("select[name=gender]").change(function(){
	r3=true;
	checkenable();
    });
    
    
    $("input[name=prolific_id]").change(function(){
	r5=($(this).val().trim() !== "");
	checkenable();
    });

    function checkenable(){
	if (r1 && r2 && r3 && r4 && r5){
	    $('#next').removeAttr('disabled');
	}
	else {
	    $('#next').prop('disabled', true);
	}
    }

    $("#next").click(function () {
    	record_responses();
    	psiTurk.saveData();       
       currentview = new VidCheck();	
	
 
    });
};


var VidCheck = function() {
    
    var error_message = "<h1>Oops!</h1><p>Something went wrong submitting your information. This might happen if you lose your internet connection. Press the button to resubmit.</p><button id='resubmit'>Resubmit</button>";

    var ppcounter = 0;
    var rscounter = 0;

    record_responses = function() {
        psiTurk.recordTrialData({'phase':'vidcheck', 'status':'submit'});	
    };

    prompt_resubmit = function() {
        replaceBody(error_message);
        $("#resubmit").click(resubmit);
    };

    resubmit = function() {
        replaceBody("<h1>Trying to resubmit...</h1>");
        reprompt = setTimeout(prompt_resubmit, 10000);
        psiTurk.saveData({
            success: function() {
                clearInterval(reprompt);
            }, 
            error: prompt_resubmit
        });
    };
    
    // Load the questionnaire snippet 
    psiTurk.showPage('check_video.html');

    psiTurk.recordTrialData({'phase':'vidcheck', 'status':'begin'});

    var r1, r2, r3 = false;
   
    function checkenable(){
        if (r1 && r2 && r3){
            $('#next').removeAttr('disabled');
        }
        else {
            $('#next').prop('disabled', true);
        }
    }

    $("input[name=seeword]").keyup(function(){
        var word = $("input[name=seeword]").val();
        word = word.toLowerCase();
        r1 = false;
        if (word.includes("amazing")) {
            r1=true;
        }
        checkenable();
    });

    $("input[name=hearword]").keyup(function(){
        var word = $("input[name=hearword]").val();
        word = word.toLowerCase();
        r2 = false;
        if (word.includes("forest")) {
            r2 = true;
        }
        checkenable();
    });
    
    $("#video1").on('ended', function() {
        psiTurk.recordTrialData({'phase':'vidcheck', 'status':'video ended'});
        r3 = true;
        checkenable();
    });
    
    $("#ppbutton").click(function () {
        psiTurk.recordTrialData({'phase':'vidcheck', 'status':'play/pause clicked: '+ppcounter});
        ppcounter += 1;
    });
    
    $("#rsbutton").click(function () {
        psiTurk.recordTrialData({'phase':'vidcheck', 'status':'restart clicked: '+rscounter});
        rscounter += 1;
    });

    $("#next").click(function () {
        record_responses();
        currentview = new StartExperiment();
    });
};

/*var Nback = function() {

var error_message = "<h1>Oops!</h1><p>Something went wrong submitting your information. This might happen if you lose your internet connection. Press the button to resubmit.</p><button id='resubmit'>Resubmit</button>";

 psiTurk.showPage('NBack_video.html');
 
 if (condition == 0 || condition == 3 || condition == 6) {
 $("#N").show()
 $("#N").trigger('play');
  $("#N_1").hide()
   $("#N_2").hide()
 }
 
 if (condition == 1 || condition == 4 || condition == 7) {
 $("#N").hide()
  $("#N_1").show()
   $("#N_1").trigger('play');
   $("#N_2").hide()
 }
  

 if (condition == 2 || condition == 5 || condition == 8) {
 $("#N").hide()
  $("#N_1").hide()
   $("#N_2").show()
    $("#N_2").trigger('play');
 }


$("#next").click(function () {    	    
       currentview = new StartExperiment();
	 
    });} */



var StartExperiment = function() {

var error_message = "<h1>Oops!</h1><p>Something went wrong submitting your information. This might happen if you lose your internet connection. Press the button to resubmit.</p><button id='resubmit'>Resubmit</button>";

 psiTurk.showPage('Start_Experiment.html');


$("#next").click(function () {
    	    
       currentview = new StroopExperiment();
	 
    });

}


var StroopExperiment = function() {

var error_message = "<h1>Oops!</h1><p>Something went wrong submitting your information. This might happen if you lose your internet connection. Press the button to resubmit.</p><button id='resubmit'>Resubmit</button>";


 var yes = 1 ;
 var no = 1;
 var invalid =1;
 var valid =1; 


 record_responses = function() {
        psiTurk.recordTrialData({'phase':'Task', 'status':'submit'});	
    };

    prompt_resubmit = function() {
        replaceBody(error_message);
        $("#resubmit").click(resubmit);
    };

    resubmit = function() {
        replaceBody("<h1>Trying to resubmit...</h1>");
        reprompt = setTimeout(prompt_resubmit, 10000);
        psiTurk.saveData({
            success: function() {
                clearInterval(reprompt);
            }, 
            error: prompt_resubmit
        });
    };


 psiTurk.showPage('experiment.html');

// Communication prompts belong to the number-memory task pane. Moving them
// inside #msg1 makes the existing task/teammate toggle hide them with that pane.
$("#id_confrmdiv, #id_block, #id_wh").appendTo("#msg1");

// The template still contains legacy three-berth controls and video elements.
// Remove them so the active task can only offer and display Berths 1 and 2.
$("#id_Berth3, #Berth3, #SA_Berth3, " +
  "#1block_3drop, #2block_3drop, #3block, #3block_1drop, " +
  "#3block_2drop, #bag_berth_3").remove();

// Prompt panels must start hidden. The selected communication strategy will
// reveal only its own panel at the appropriate time.
$("#id_confrmdiv, #id_block, #id_wh, #id_SA, #id_workload").hide();

function setSituationAwarenessScreenActive(isActive) {
    $("body").toggleClass("sa-active", isActive);
    $("#id_SA").toggle(isActive);
}

// =====================================================
// CANCEL TIMEOUT WHEN HUMAN RESPONDS
// =====================================================

$(document)
    .off("click.robotResponseDeadline")
    .on(
        "click.robotResponseDeadline",

        "#id_truebtn, #id_falsebtn, " +
        "#id_Berth1, #id_Berth2, " +
        "#Berth1, #Berth2",

        function () {

            var pending = activeRobotResponse;

            if (
                !pending ||
                pending.serial !== robotQuestionSerial
            ) {
                return;
            }

            // Human answered before the deadline.
            cancelRobotResponseDeadline();

            // In the Yes/No strategy, selecting No opens
            // another question asking for a berth.
            if (
                this.id === "id_falsebtn" &&
                pending.stage === "initial"
            ) {

                var strategy = pending.strategy;

                var blockedIndex = pending.blockedIndex;

                var serial = pending.serial;

                // Allow the existing No handler to display
                // the follow-up berth-selection options.
                setTimeout(function () {

                    if (
                        !experimentEnded &&
                        serial === robotQuestionSerial &&
                        $("#id_block").length > 0 &&
			 $("#id_block").css("display") !== "none"
                    ) {

                        startRobotResponseDeadline(
                            strategy,
                            blockedIndex,
                            serial,
                            "followup"
                        );
                    }

                }, 0);
            }
        }
    );

// Existing response handlers record rewards and start the appropriate videos.
// This delegated handler runs afterward and guarantees that the answered panel
// is dismissed in every question/video branch.
$(document).on(
    "click.communicationPromptCleanup",
    "#id_truebtn, #id_falsebtn, #id_Berth1, #id_Berth2, #Berth1, #Berth2, #SA_Berth1, #SA_Berth2",
    function () {
        if (this.id === "SA_Berth1" || this.id === "SA_Berth2") {
            setSituationAwarenessScreenActive(false);
            $("#SA_Berth1, #SA_Berth2").hide();
            return;
        }

        if (this.id === "id_truebtn" || this.id === "id_falsebtn") {
            $("#id_confrmdiv, #id_truebtn, #id_falsebtn").hide();
            return;
        }

        if (this.id === "id_Berth1" || this.id === "id_Berth2") {
            $("#id_block, #id_Berth1, #id_Berth2").hide();
            return;
        }

        $("#id_wh, #Berth1, #Berth2").hide();
    }
);

// Workload and situation-awareness questions run on independent timers. When
// both overlays have expired, explicitly restore the task pane and synchronize
// the task/teammate toggle so unanswered questions cannot trap the participant
// in an overlay-to-overlay loop.
function restoreTaskPaneWhenQuestionsClear() {
    if ($("#id_workload").is(":visible") || $("#id_SA").is(":visible")) {
        return;
    }

    $(".hidemsg").hide();
    $("#msg1").show();
    $(".js-button").text("View Teammate");

    if (typeof index !== "undefined") {
        index = 2;
    }
}


// Workload Scale -------------------------------------------------------------------------------------------------------------------------------------------------------------

startExperimentInterval(workload, 50000);

var question = ['Rate your workload on a scale of 1-3'];

workload_one = 0;
workload_two = 0;
workload_three = 0;
var workloadPromptActive = false;

// While the workload question is open, prevent the number-memory task from
// receiving key presses. Key presses on the workload buttons are still allowed.
$(document).on("keypress.workloadLock", function (event) {
    if (!workloadPromptActive) {
        return;
    }

    event.stopImmediatePropagation();
    if ($(event.target).closest("#id_workload").length === 0) {
        event.preventDefault();
    }
});

function setWorkloadScreenActive(isActive) {
    workloadPromptActive = isActive;
    $("body").toggleClass("workload-active", isActive);
    $(".js-button").prop("disabled", isActive);
    $("#msg1, #msg2, #experiment-controls")
        .prop("inert", isActive)
        .attr("aria-hidden", isActive ? "true" : null);
}

function workload() {
    // Preserve the original timed progression: an unanswered workload prompt
    // expires when the next cycle starts. Release its interaction lock before
    // hiding it so communication buttons cannot be left inert.
    if (workloadPromptActive) {
        setWorkloadScreenActive(false);
    }

    $("#question").html(question);
    $("#id_workload").hide();
    restoreTaskPaneWhenQuestionsClear();

    startExperimentTimeout(function () {
        setWorkloadScreenActive(true);
        $("#id_workload").show();
        $("#id_one").show();
        $("#id_two").show();
        $("#id_three").show();
        $("#id_one").trigger("focus");

        $("#id_one")
            .off("click.workload")
            .on("click.workload", function () {
                psiTurk.recordTrialData({
                    'phase': 'Workload',
                    'status': 'workload_one'
                });

                $("#id_workload").hide();
                setWorkloadScreenActive(false);
                $("#question").hide();
                $("#id_one, #id_two, #id_three").hide();
            });

        $("#id_two")
            .off("click.workload")
            .on("click.workload", function () {
                psiTurk.recordTrialData({
                    'phase': 'Workload',
                    'status': 'workload_two'
                });

                $("#id_workload").hide();
                setWorkloadScreenActive(false);
                $("#question").hide();
                $("#id_one, #id_two, #id_three").hide();
            });

        $("#id_three")
            .off("click.workload")
            .on("click.workload", function () {
                psiTurk.recordTrialData({
                    'phase': 'Workload',
                    'status': 'workload_three'
                });

                $("#id_workload").hide();
                setWorkloadScreenActive(false);
                $("#question").hide();
                $("#id_one, #id_two, #id_three").hide();
            });
    }, 25000);
}

workload();
//--------------------------------------------------------------------------------------------------------------------



$("#1block").hide() ;
$("#1block_2drop").hide() ;
$("#2block").hide();
$("#2block_1drop").hide() ;
$("#bag_berth_1").hide() ;
$("#bag_berth_2").hide() ;

// Silent commm---------------------------------------------------------- // introduce malfunction --evn silent can cause malfunction

var silent_questions = ['I think Berth1 is blocked.',
                       'I think Berth2 is blocked.'];
                    
var ne_silent=0;                  

var silentclear;
var random_video;

function silentFunction(){

// Randomly select the blocked berth
random_video = Math.floor(Math.random() * numberOfBerths);

// Preserve the blocked berth for this trial
const blockedBerthForTrial = random_video;

// Select the correct statement
var randomQuestion_silent = blockedBerthForTrial;

if ((silent_questions[randomQuestion_silent] == 'I think Berth1 is blocked.') ||(silent_questions[randomQuestion_silent] == 'I think Berth2 is blocked.'))   {

psiTurk.recordTrialData({'phase':'silent_question', 'status':silent_questions[randomQuestion_silent]}); // Correct statement based on the blocked berth

if (blockedBerthForTrial == 0) {$("#1block").show() ; // reward assign based on actions 
$("#1block").trigger('play');
psiTurk.recordTrialData({'phase':'SA_video', 'status':'random video 0'});
psiTurk.recordTrialData({'phase':'silent_video_shown', 'status':'Berth 1 blocked'});
$("#1block_2drop").hide() ;
$("#2block").hide();
$("#2block_1drop").hide() ;
$("#bag_berth_1").hide();
$("#bag_berth_2").hide();
console.log("video0");
}

if (blockedBerthForTrial == 1) { // reward assign based on actions
psiTurk.recordTrialData({'phase':'SA_video', 'status':'random video 1'}); 
psiTurk.recordTrialData({'phase':'silent_video_shown', 'status':'Berth 2 blocked'});
$("#2block").show() ;
$("#2block").trigger('play');
$("#1block_2drop").hide() ;
$("#1block").hide();
$("#2block_1drop").hide() ;
$("#bag_berth_1").hide();
$("#bag_berth_2").hide();
console.log("video1");
}


/* if (blockedBerthForTrial == 2) { // reward assign based on actions 
psiTurk.recordTrialData({'phase':'silent_video_shown', 'status':'Berth 3 blocked'});psiTurk.recordTrialData({'phase':'SA_video', 'status':'random video 2'});
$("#3block").show() ;
$("#3block").trigger('play');
$("#1block_2drop").hide() ;
$("#1block_3drop").hide() ;
$("#2block").hide();
$("#2block_1drop").hide() ;
$("#2block_3drop").hide() ;
$("#1block").hide();
$("#3block_2drop").hide() ;
$("#3block_1drop").hide() ;
$("#bag_berth_1").hide();
$("#bag_berth_2").hide();
$("#bag_berth_3").hide(); console.log("video2");
} */
}

ne_silent = silent_questions[randomQuestion_silent];
//$("#random_silent").html(wh_questions[randomQuestion_wh]);
silentclear = startExperimentTimeout ( function () {


if ( silent_questions[randomQuestion_silent] == 'I think Berth1 is blocked.') {
         
          
 if (blockedBerthForTrial == 0) {         

$("#1block").hide() ; // reward assign based on actions 


$("#1block_2drop").show(); // robot action 
$("#1block_2drop").trigger('play'); psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#1block_2drop'});
$("#2block").hide();
$("#1block").hide();
$("#2block_1drop").hide() ;
$("#bag_berth_2").hide();
$("#bag_berth_1").hide();
psiTurk.recordTrialData({'phase':'Reward_yes_no', 'status':'Reward +50'});
               
        

}

 if (blockedBerthForTrial == 1) {         

$("#2block_1drop").show();  psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#2block_1drop'});
$("#2block_1drop").trigger('play');
$("#2block").hide();
$("#1block").hide();
$("#1block_2drop").hide() ;
$("#bag_berth_1").hide();
$("#bag_berth_2").hide();psiTurk.recordTrialData({'phase':'Reward_yes_no', 'status':'Reward -100'});           
     
   
 }

/* if   (blockedBerthForTrial == 2) { // action taken by the robot
 
$("#3block_1drop").show();  psiTurk.recordTrialData({'phase':'yes_no_put_bag', 'status':'#3block_1drop'}); 
$("#3block_1drop").trigger('play');
$("#2block").hide();
$("#1block").hide();
$("#1block_2drop").hide() ;
$("#1block_3drop").hide() ;
$("#3block").hide();
$("#2block_1drop").hide() ;
$("#2block_3drop").hide() ;
$("#bag_berth_2").hide();
$("#bag_berth_1").hide();$("#3block_2drop").hide() ; $("#bag_berth_3").hide();
psiTurk.recordTrialData({'phase':'Reward_yes_no', 'status':'Reward -100'});
   
   
 }*/
 
// tune reward based on user click here robot is silent so no user intervention--- 
 
/*  if (random_video_berth1 ==0) { $("#1block_3drop").hide() ; $("#bag_berth_1").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward +50'}); //correct reward high
 psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#1block_2drop'}); }
  if (random_video_berth1 ==1) { $("#1block_2drop").hide() ; $("#bag_berth_1").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward +30'}); //correct reward medium
 psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#1block_3drop'}); }
  if (random_video_berth1 ==2) { $("#1block_3drop").hide() ; $("#1block_2drop").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward -100'}); //incorrect reward large negative
 psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#bag_berth_1'}); } 
 
 if (random_video_berth2 ==0) { $("#2block_3drop").hide() ; $("#bag_berth_2").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward 50'}); //correct reward high
psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#2block_1drop'}); }
if (random_video_berth2 ==1) { $("#2block_1drop").hide() ; $("#bag_berth_2").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward +30'}); //correct reward medium
psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#2block_3drop'});}
if (random_video_berth2 ==2) { $("#2block_1drop").hide() ; $("#2block_3drop").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward -100'});//correct reward large negative
psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#bag_berth_2'});}
 
  if (random_video_berth3 ==0) { $("#3block_2drop").hide() ; $("#bag_berth_3").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward +50'}); //correct reward high
 psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#3block_1drop'}); }
  if (random_video_berth3 ==1) { $("#3block_1drop").hide() ; $("#bag_berth_3").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward +30'}); //correct reward medium
 psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#3block_2drop'}); }
  if (random_video_berth3 ==2) { $("#3block_1drop").hide() ; $("#3block_2drop").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward -100'}); //correct reward large negative
  psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#bag_berth_3'});}  */

}

if ( silent_questions[randomQuestion_silent] == 'I think Berth2 is blocked.') {
         
          
 if (blockedBerthForTrial == 0) {         

$("#1block_2drop").show(); // robot action 
$("#1block_2drop").trigger('play'); psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#1block_2drop'});
$("#2block").hide();
$("#1block").hide();
$("#2block_1drop").hide() ;
$("#2block_3drop").hide() ;
$("#3block").hide();
$("#3block_1drop").hide() ;
$("#3block_2drop").hide() ;
$("#bag_berth_2").hide();
$("#bag_berth_3").hide();
 $("#1block_3drop").hide() ; $("#bag_berth_1").hide();
psiTurk.recordTrialData({'phase':'Reward_yes_no', 'status':'Reward -100'});     

}

 if (blockedBerthForTrial == 1) {         

$("#2block_1drop").show();  psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#2block_1drop'});
$("#2block_1drop").trigger('play');
$("#2block").hide();
$("#1block").hide();
$("#1block_2drop").hide() ;
$("#1block_3drop").hide() ;
$("#3block").hide();
$("#3block_1drop").hide() ;
$("#3block_2drop").hide() ;
$("#bag_berth_1").hide();
$("#bag_berth_3").hide();$("#2block_3drop").hide() ; $("#bag_berth_2").hide();psiTurk.recordTrialData({'phase':'Reward_yes_no', 'status':'Reward +50'});          
     
   
 }

/* if   (blockedBerthForTrial == 2) {  
 
$("#3block_1drop").show();  psiTurk.recordTrialData({'phase':'yes_no_put_bag', 'status':'#3block_1drop'}); 
$("#3block_1drop").trigger('play');
$("#2block").hide();
$("#1block").hide();
$("#1block_2drop").hide() ;
$("#1block_3drop").hide() ;
$("#3block").hide();
$("#2block_1drop").hide() ;
$("#2block_3drop").hide() ;
$("#bag_berth_2").hide();
$("#bag_berth_1").hide();$("#3block_2drop").hide() ; $("#bag_berth_3").hide();
psiTurk.recordTrialData({'phase':'Reward_yes_no', 'status':'Reward -100'});
   
 }*/
 
/*  if (random_video_berth1 ==0) { $("#1block_3drop").hide() ; $("#bag_berth_1").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward +50'}); //correct reward high
 psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#1block_2drop'}); }
  if (random_video_berth1 ==1) { $("#1block_2drop").hide() ; $("#bag_berth_1").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward +30'}); //correct reward medium
 psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#1block_3drop'}); }
  if (random_video_berth1 ==2) { $("#1block_3drop").hide() ; $("#1block_2drop").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward -100'}); //incorrect reward large negative
 psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#bag_berth_1'}); }  
 
 
if (random_video_berth2 ==0) { $("#2block_3drop").hide() ; $("#bag_berth_2").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward 50'}); //correct reward high
psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#2block_1drop'}); }
if (random_video_berth2 ==1) { $("#2block_1drop").hide() ; $("#bag_berth_2").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward +30'}); //correct reward medium
psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#2block_3drop'});}
if (random_video_berth2 ==2) { $("#2block_1drop").hide() ; $("#2block_3drop").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward -100'});//correct reward large negative
psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#bag_berth_2'});}

 
  if (random_video_berth3 ==0) { $("#3block_2drop").hide() ; $("#bag_berth_3").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward +50'}); //correct reward high
 psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#3block_1drop'}); }
  if (random_video_berth3 ==1) { $("#3block_1drop").hide() ; $("#bag_berth_3").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward +30'}); //correct reward medium
 psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#3block_2drop'}); }
  if (random_video_berth3 ==2) { $("#3block_1drop").hide() ; $("#3block_2drop").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward -100'}); //correct reward large negative
  psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#bag_berth_3'});}  */
 

}


/* if ( silent_questions[randomQuestion_silent] == 'I think Berth3 is blocked.') {
         
          
 if (blockedBerthForTrial == 0) {         

$("#1block_2drop").show(); // robot action 
$("#1block_2drop").trigger('play'); psiTurk.recordTrialData({'phase':'yes_no_put_bag', 'status':'#1block_2drop'});
$("#2block").hide();
$("#1block").hide();
$("#2block_1drop").hide() ;
$("#2block_3drop").hide() ;
$("#3block").hide();
$("#3block_1drop").hide() ;
$("#3block_2drop").hide() ;
$("#bag_berth_2").hide();
$("#bag_berth_3").hide();
 $("#1block_3drop").hide() ; $("#bag_berth_1").hide();
psiTurk.recordTrialData({'phase':'Reward_yes_no', 'status':'Reward -100'});              
        

}

 if (blockedBerthForTrial == 1) {         

$("#2block_1drop").show();  psiTurk.recordTrialData({'phase':'yes_no_put_bag', 'status':'#2block_1drop'});
$("#2block_1drop").trigger('play');
$("#2block").hide();
$("#1block").hide();
$("#1block_2drop").hide() ;
$("#1block_3drop").hide() ;
$("#3block").hide();
$("#3block_1drop").hide() ;
$("#3block_2drop").hide() ;
$("#bag_berth_1").hide();
$("#bag_berth_3").hide();$("#2block_3drop").hide() ; $("#bag_berth_2").hide();psiTurk.recordTrialData({'phase':'Reward_yes_no', 'status':'Reward -100'});        
     
   
 }

 if   (blockedBerthForTrial == 2) {   
 
$("#3block_1drop").show();  psiTurk.recordTrialData({'phase':'yes_no_put_bag', 'status':'#3block_1drop'}); 
$("#3block_1drop").trigger('play');
$("#2block").hide();
$("#1block").hide();
$("#1block_2drop").hide() ;
$("#1block_3drop").hide() ;
$("#3block").hide();
$("#2block_1drop").hide() ;
$("#2block_3drop").hide() ;
$("#bag_berth_2").hide();
$("#bag_berth_1").hide();$("#3block_2drop").hide() ; $("#bag_berth_3").hide();
psiTurk.recordTrialData({'phase':'Reward_yes_no', 'status':'Reward +50'}); 
 }
 
/*if (random_video_berth1 ==0) { $("#1block_3drop").hide() ; $("#bag_berth_1").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward +50'}); //correct reward high
 psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#1block_2drop'}); }
  if (random_video_berth1 ==1) { $("#1block_2drop").hide() ; $("#bag_berth_1").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward +30'}); //correct reward medium
 psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#1block_3drop'}); }
  if (random_video_berth1 ==2) { $("#1block_3drop").hide() ; $("#1block_2drop").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward -100'}); //incorrect reward large negative
 psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#bag_berth_1'}); }  
 
 
if (random_video_berth2 ==0) { $("#2block_3drop").hide() ; $("#bag_berth_2").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward 50'}); //correct reward high
psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#2block_1drop'}); }
if (random_video_berth2 ==1) { $("#2block_1drop").hide() ; $("#bag_berth_2").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward +30'}); //correct reward medium
psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#2block_3drop'});}
if (random_video_berth2 ==2) { $("#2block_1drop").hide() ; $("#2block_3drop").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward -100'});//correct reward large negative
psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#bag_berth_2'});}
 
 
 
 
  if (random_video_berth3 ==0) { $("#3block_2drop").hide() ; $("#bag_berth_3").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward +50'}); //correct reward high
 psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#3block_1drop'}); }
  if (random_video_berth3 ==1) { $("#3block_1drop").hide() ; $("#bag_berth_3").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward +30'}); //correct reward medium
 psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#3block_2drop'}); }
  if (random_video_berth3 ==2) { $("#3block_1drop").hide() ; $("#3block_2drop").hide(); psiTurk.recordTrialData({'phase':'SA_silent_reward', 'status':'Reward -100'}); //correct reward large negative
  psiTurk.recordTrialData({'phase':'Silent_put_bag', 'status':'#bag_berth_3'});}
}*/

}, 5000);


};                   


var SA_question = ['Which berth is blocked?'];

// Silent SA ----------------------------------------------------------------

function sawareness_silent()


{
 const saBlockedBerth = random_video;
 $("#id_SA, #SA_Berth1, #SA_Berth2").hide();
 setSituationAwarenessScreenActive(false);
 restoreTaskPaneWhenQuestionsClear();
 $("#SA_Berth1, #SA_Berth2").off("click");
  
 startExperimentTimeout(function(){
   if (saBlockedBerth == 0)
    {
    psiTurk.recordTrialData({'phase':'SA_silent_question', 'status':'I think Berth1 is blocked.'});
    
    setSituationAwarenessScreenActive(true);
    $("#SA_Berth1").show();
    $("#SA_Berth2").show();
    // $("#SA_Berth3").show();
    $("#SA").html(SA_question);
    
    $("#SA_Berth1").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    // $("#SA_Berth3").hide();
    

psiTurk.recordTrialData({'phase':'SA_silent', 'status':'SA_Berth1'});
    }); 
    
   $("#SA_Berth2").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    // $("#SA_Berth3").hide();
    

psiTurk.recordTrialData({'phase':'SA_silent', 'status':'SA_Berth2'});
    });
    
   
   /* $("#SA_Berth3").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    // $("#SA_Berth3").hide();
    

psiTurk.recordTrialData({'phase':'SA_silent',  'status':'SA_Berth3'});
    });   */ 
    
    }
    
    
     
    if (saBlockedBerth == 1)
    {
    psiTurk.recordTrialData({'phase':'SA_silent_question', 'status':'I think Berth2 is blocked.'});
    setSituationAwarenessScreenActive(true);
    $("#SA_Berth1").show();
    $("#SA_Berth2").show();
    // $("#SA_Berth3").show();
    $("#SA").html(SA_question);
    
    $("#SA_Berth1").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    // $("#SA_Berth3").hide();
    

psiTurk.recordTrialData({'phase':'SA_silent', 'status':'SA_Berth1'});
    }); 
    
   $("#SA_Berth2").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    // $("#SA_Berth3").hide();
    

psiTurk.recordTrialData({'phase':'SA_silent', 'status':'SA_Berth2'});
    });
    
   
  /*  $("#SA_Berth3").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    // $("#SA_Berth3").hide();
    

psiTurk.recordTrialData({'phase':'SA_silent', 'status':'SA_Berth3'});
    }); */
    
     
    }
     
/*     if (saBlockedBerth == 2)
    {
    psiTurk.recordTrialData({'phase':'SA_silent_question', 'status':'I think Berth3 is blocked.'});
    setSituationAwarenessScreenActive(true);
    $("#SA_Berth1").show();
    $("#SA_Berth2").show();
    // $("#SA_Berth3").show();
    $("#SA").html(SA_question);
    
    $("#SA_Berth1").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    // $("#SA_Berth3").hide();
    

psiTurk.recordTrialData({'phase':'SA_silent', 'status':'SA_Berth1'});
    }); 
    
   $("#SA_Berth2").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    // $("#SA_Berth3").hide();
    

psiTurk.recordTrialData({'phase':'SA_silent', 'status':'SA_Berth2'});
    });
    
   
    $("#SA_Berth3").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    // $("#SA_Berth3").hide();
    

psiTurk.recordTrialData({'phase':'SA_silent',  'status':'SA_Berth3'});
    });
    
    } */
      }, 45000);
  } 
  
/****************
* Communication Strategy yes no *
****************/ 

$("#1block").hide();
$("#1block_2drop").hide();
$("#2block").hide();
$("#2block_1drop").hide() ;
$("#bag_berth_1").hide() ;
$("#bag_berth_2").hide() ;


var questions = ['I think Berth 1 is blocked. Can I put the bag on Berth 2?',
                 'I think Berth 2 is blocked. Can I put the bag on Berth 1?'];
                   
    
var follow_up = ['Then where do you want me to put it?']; 
var myfunctionclear;
var ne = 0;

var random_video;
 
function myFunction(){

    // Cancel the previous robot response timeout.
    cancelRobotResponseDeadline();

    // Give this robot question a unique identifier.
    var thisRobotQuestionSerial = ++robotQuestionSerial;

    $("#id_truebtn, #id_falsebtn, #id_Berth1, #id_Berth2").off("click");
    
// Randomly select the blocked berth
random_video = Math.floor(Math.random() * numberOfBerths);

// Preserve the blocked berth for this trial
const blockedBerthForTrial = random_video;

// Select 70% correct and 30% incorrect questions
var randomQuestion =
    selectRobotQuestion(blockedBerthForTrial);

var robotQuestionCorrect =
    randomQuestion === blockedBerthForTrial;

psiTurk.recordTrialData({
    phase: "yn_question",
    status: "question" + questions[randomQuestion],
    question_id: thisRobotQuestionSerial,
    strategy: "yes_no",
    blocked_berth: "Berth " + (blockedBerthForTrial + 1),
    vacant_berth: "Berth " + (2 - blockedBerthForTrial),
    robot_perceived_blocked_berth:
        "Berth " + (randomQuestion + 1),
    robot_question_correctness: robotQuestionCorrect
        ? "correct" : "incorrect",
    robot_question_accuracy: robotQuestionAccuracy
});


if ((questions[randomQuestion] == 'I think Berth 1 is blocked. Can I put the bag on Berth 2?') || (questions[randomQuestion] ==  'I think Berth 2 is blocked. Can I put the bag on Berth 1?'))   
{

if (blockedBerthForTrial == 0) {$("#1block").show() ;
$("#1block").trigger('play');
psiTurk.recordTrialData({'phase':'yn_video_shown', 'status':'Berth1 is blocked.'});
$("#1block_2drop").hide() ;
$("#2block").hide();
$("#2block_1drop").hide() ;
$("#bag_berth_1").hide();
$("#bag_berth_2").hide();
}

if (blockedBerthForTrial == 1) {
psiTurk.recordTrialData({'phase':'yn_video_shown', 'status':'Berth2 is blocked.'});
$("#2block").show() ;
$("#2block").trigger('play');
$("#1block_2drop").hide() ;
$("#1block").hide();
$("#2block_1drop").hide() ;
$("#bag_berth_1").hide();
$("#bag_berth_2").hide();
}


/*if (blockedBerthForTrial == 2) {
psiTurk.recordTrialData({'phase':'yn_video_shown', 'status':'Berth3 is blocked.'});
$("#3block").show() ;
$("#3block").trigger('play');
$("#1block_2drop").hide() ;
$("#1block_3drop").hide() ;
$("#2block").hide();
$("#2block_1drop").hide() ;
$("#2block_3drop").hide() ;
$("#1block").hide();
$("#3block_2drop").hide() ;
$("#3block_1drop").hide() ;
$("#bag_berth_1").hide();
$("#bag_berth_2").hide();
$("#bag_berth_3").hide();
}*/
}

ne = questions[randomQuestion];

$("#random").html(questions[randomQuestion]);
    
$("#id_confrmdiv").hide();
$("#id_block").hide();


myfunctionclear = startExperimentTimeout(function () {

    // Ignore delayed callbacks from an older robot question.
    if (thisRobotQuestionSerial !== robotQuestionSerial) {
        return;
    }

    $("#id_confrmdiv").show();
    $("#id_truebtn").show();
    $("#id_falsebtn").show();

    // Wait up to 20 seconds for Yes or No.
    startRobotResponseDeadline(
        "yes_no",
        blockedBerthForTrial,
        thisRobotQuestionSerial,
        "initial"
    );

// YES RESPONSE
$("#id_truebtn").click(function () {

    if (!isActiveRobotQuestion(
        thisRobotQuestionSerial, "initial"
    )) return;

    psiTurk.recordTrialData({
        phase: "Comm_yes_no",
        status: "yes ",
        question_id: thisRobotQuestionSerial,
        response_stage: "initial",
        human_response: robotQuestionCorrect
            ? "correct" : "incorrect"
    });

    completeHumanPlacement(
        "yes_no",
        blockedBerthForTrial,
        randomQuestion,
        thisRobotQuestionSerial,
        1 - randomQuestion,
        "initial"
    );
});


// NO RESPONSE
$("#id_falsebtn").click(function () {

    if (!isActiveRobotQuestion(
        thisRobotQuestionSerial, "initial"
    )) return;

    psiTurk.recordTrialData({
        phase: "Comm_yes_no",
        status: "no ",
        question_id: thisRobotQuestionSerial,
        response_stage: "initial",
        human_response: robotQuestionCorrect
            ? "incorrect" : "correct"
    });

    $("#id_confrmdiv, #id_truebtn, #id_falsebtn").hide();

    $("#id_truebtn, #id_falsebtn").off("click");

    // Display follow-up question
    $("#followup").html(follow_up);

    psiTurk.recordTrialData({
        phase: "followup_question",
        status: "follow up",
        question_id: thisRobotQuestionSerial
    });

    $("#id_block, #id_Berth1, #id_Berth2").show();

    // Human selects Berth 1
    $("#id_Berth1").off("click").click(function () {

        completeHumanPlacement(
            "yes_no",
            blockedBerthForTrial,
            randomQuestion,
            thisRobotQuestionSerial,
            0,
            "followup"
        );
    });

    // Human selects Berth 2
    $("#id_Berth2").off("click").click(function () {

        completeHumanPlacement(
            "yes_no",
            blockedBerthForTrial,
            randomQuestion,
            thisRobotQuestionSerial,
            1,
            "followup"
        );
    });

    // Existing delegated click handler starts
    // the follow-up response deadline.
});


}, 5000);

};
    
//SA_yes/no ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------

var SA_correct = 0;
var SA_incorrect = 0;

var SA_question = ['Which berth is blocked?'];



function sawareness(){
const saBlockedBerth = random_video;
$("#id_SA, #SA_Berth1, #SA_Berth2").hide();
setSituationAwarenessScreenActive(false);
restoreTaskPaneWhenQuestionsClear();
$("#SA_Berth1, #SA_Berth2").off("click");

startExperimentTimeout(function(){
    
   if (saBlockedBerth == 0)
    {
    psiTurk.recordTrialData({'phase':'SA_yn_block',  'status':'Berth1 is blocked'}); 
    setSituationAwarenessScreenActive(true);
    $("#SA_Berth1").show();
    $("#SA_Berth2").show();
    // $("#SA_Berth3").show();
    $("#SA").html(SA_question);
    
    $("#SA_Berth1").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    // $("#SA_Berth3").hide();
    
    SA_correct +=1;
           //psiTurk.recordTrialData({'phase':'SA_yes_no', 'status':'SA_correct'+SA_correct});
           psiTurk.recordTrialData({'phase':'SA_yn',  'status':'Berth1'}); 
    }); 
    
   $("#SA_Berth2").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    // $("#SA_Berth3").hide();
    
    SA_incorrect +=1;
//psiTurk.recordTrialData({'phase':'SA_yes_no', 'status':'SA_incorrect'+SA_incorrect});
           psiTurk.recordTrialData({'phase':'SA_yn',  'status':'Berth2'}); 
    });
    
   
 /*   $("#SA_Berth3").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    $("#SA_Berth3").hide();
    
    SA_incorrect +=1;
//psiTurk.recordTrialData({'phase':'SA_yes_no',  'status':'SA_incorrect'+SA_incorrect});
           psiTurk.recordTrialData({'phase':'SA_yn',  'status':'Berth3'}); 
    });  */  
    
    }
    
    
   if (saBlockedBerth == 1)
    {
        psiTurk.recordTrialData({'phase':'SA_yn_block',  'status':'Berth2 is blocked'}); 
 setSituationAwarenessScreenActive(true);
    $("#SA_Berth1").show();
    $("#SA_Berth2").show();
    // $("#SA_Berth3").show();
    $("#SA").html(SA_question);
    
    $("#SA_Berth1").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    // $("#SA_Berth3").hide();
    
    SA_incorrect +=1;
//psiTurk.recordTrialData({'phase':'SA_yes_no', 'status':'SA_correct'+SA_correct});
           psiTurk.recordTrialData({'phase':'SA_yn',  'status':'Berth1'}); 
    }); 
    
   $("#SA_Berth2").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    // $("#SA_Berth3").hide();
    
    SA_correct +=1;
//psiTurk.recordTrialData({'phase':'SA_yes_no', 'status':'SA_incorrect'+SA_incorrect});
           psiTurk.recordTrialData({'phase':'SA_yn',  'status':'Berth2'}); 
    });
    
   
  /*  $("#SA_Berth3").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    $("#SA_Berth3").hide();
    
    SA_incorrect +=1;
//psiTurk.recordTrialData({'phase':'SA_yes_no',  'status':'SA_incorrect'+SA_incorrect});
           psiTurk.recordTrialData({'phase':'SA_yn',  'status':'Berth3'}); 
    });*/
       
    
    }
    
   /* if (saBlockedBerth == 2)
    {
        psiTurk.recordTrialData({'phase':'SA_yn_block',  'status':'Berth3 is blocked'}); 
    setSituationAwarenessScreenActive(true);
    $("#SA_Berth1").show();
    $("#SA_Berth2").show();
    $("#SA_Berth3").show();
    $("#SA").html(SA_question);
    
    $("#SA_Berth1").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    $("#SA_Berth3").hide();
    
    SA_incorrect +=1;
//psiTurk.recordTrialData({'phase':'SA_yes_no', 'status':'SA_incorrect'+SA_incorrect});
           psiTurk.recordTrialData({'phase':'SA_yn',  'status':'Berth1'}); 
    }); 
    
   $("#SA_Berth2").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    $("#SA_Berth3").hide();
    
    SA_correct +=1;
//psiTurk.recordTrialData({'phase':'SA_yes_no', 'status':'SA_correct'+SA_correct});
           psiTurk.recordTrialData({'phase':'SA_yn',  'status':'Berth2'}); 
    });
    
   
    $("#SA_Berth3").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    $("#SA_Berth3").hide();
    
    SA_incorrect +=1;
//psiTurk.recordTrialData({'phase': 'SA_yes_no',  'status':'SA_incorrect'+SA_incorrect});
           psiTurk.recordTrialData({'phase':'SA_yn',  'status':'Berth3'}); 
    });
    
    
    
    }*/

   }, 45000);
  } 
  
/****************
* Communication Strategy wh *
****************/ 
var SA_question = ['Which berth is blocked?'];

var wh_questions = ['I think Berth1 is blocked. Where you want me to put this bag?',
                    'I think Berth2 is blocked. Where you want me to put this bag?'];
                    
var ne_wh=0;                  
var whclear;
var random_video;   
function whFunction(){

    // Cancel the previous response deadline.
    cancelRobotResponseDeadline();

    // Give this WH question a unique identifier.
    var thisRobotQuestionSerial = ++robotQuestionSerial;

    $("#Berth1, #Berth2").off("click");

// Randomly select the blocked berth
random_video = Math.floor(Math.random() * numberOfBerths);

// Preserve the blocked berth for this trial
const blockedBerthForTrial = random_video;

// Select 70% correct and 30% incorrect WH questions
var randomQuestion_wh =
    selectRobotQuestion(blockedBerthForTrial);

var robotQuestionCorrect =
    randomQuestion_wh === blockedBerthForTrial;

psiTurk.recordTrialData({
    phase: "wh_question",
    status: "question" + wh_questions[randomQuestion_wh],
    question_id: thisRobotQuestionSerial,
    strategy: "wh",
    blocked_berth: "Berth " + (blockedBerthForTrial + 1),
    vacant_berth: "Berth " + (2 - blockedBerthForTrial),
    robot_perceived_blocked_berth:
        "Berth " + (randomQuestion_wh + 1),
    robot_question_correctness: robotQuestionCorrect
        ? "correct" : "incorrect",
    robot_question_accuracy: robotQuestionAccuracy
});


if ((wh_questions[randomQuestion_wh] == 'I think Berth1 is blocked. Where you want me to put this bag?')|| (wh_questions[randomQuestion_wh] == 'I think Berth2 is blocked. Where you want me to put this bag?') )
{

if (blockedBerthForTrial == 0) {
$("#1block").show() ;
$("#1block").trigger('play'); psiTurk.recordTrialData({'phase':'wh_video_shown',  'status':'Berth1 is blocked'}); 
$("#1block_2drop").hide() ;
$("#2block").hide();
$("#2block_1drop").hide() ;
$("#bag_berth_1").hide();
$("#bag_berth_2").hide();
}

if (blockedBerthForTrial == 1) {

$("#2block").show() ;psiTurk.recordTrialData({'phase':'wh_video_shown',  'status':'Berth2 is blocked'}); 
$("#2block").trigger('play');
$("#1block_2drop").hide() ;
$("#1block").hide();
$("#2block_1drop").hide() ;
$("#bag_berth_1").hide();
$("#bag_berth_2").hide();
}


/*if (blockedBerthForTrial == 2) {

$("#3block").show(); psiTurk.recordTrialData({'phase':'wh_video_shown',  'status':'Berth3 is blocked'}); 
$("#3block").trigger('play');
$("#1block_2drop").hide() ;
$("#1block_3drop").hide() ;
$("#2block").hide();
$("#2block_1drop").hide() ;
$("#2block_3drop").hide() ;
$("#1block").hide();
$("#3block_2drop").hide() ;
$("#3block_1drop").hide() ;
$("#bag_berth_1").hide();
$("#bag_berth_2").hide();
$("#bag_berth_3").hide();
}*/
}


ne_wh = wh_questions[randomQuestion_wh];
$("#random_wh").html(wh_questions[randomQuestion_wh]);

    
$("#id_wh").hide(); 

whclear = startExperimentTimeout(function () {

    // Ignore callbacks belonging to previous questions.
    if (thisRobotQuestionSerial !== robotQuestionSerial) {
        return;
    }

    // Start the response deadline.
    startRobotResponseDeadline(
        "wh",
        blockedBerthForTrial,
        thisRobotQuestionSerial,
        "initial"
    );

$("#id_wh, #Berth1, #Berth2").show();

$("#Berth1").click(function () {

    completeHumanPlacement(
        "wh",
        blockedBerthForTrial,
        randomQuestion_wh,
        thisRobotQuestionSerial,
        0,
        "initial"
    );
});

$("#Berth2").click(function () {

    completeHumanPlacement(
        "wh",
        blockedBerthForTrial,
        randomQuestion_wh,
        thisRobotQuestionSerial,
        1,
        "initial"
    );
}); 
},25000)
 
}

// SA_wh -------------------------------------------------------------------------------------------------------------------------------

function sawareness_wh(){
 const saBlockedBerth = random_video;
 $("#id_SA, #SA_Berth1, #SA_Berth2").hide();
 setSituationAwarenessScreenActive(false);
 restoreTaskPaneWhenQuestionsClear();
 $("#SA_Berth1, #SA_Berth2").off("click");
  
 startExperimentTimeout(function(){
   if (saBlockedBerth == 0)
    {
    psiTurk.recordTrialData({'phase':'SA_wh_block',  'status':'Berth1 is blocked'});
    setSituationAwarenessScreenActive(true);
    $("#SA_Berth1").show();
    $("#SA_Berth2").show();
    // $("#SA_Berth3").show();
    $("#SA").html(SA_question);
    
    $("#SA_Berth1").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    // $("#SA_Berth3").hide();
    
    SA_correct +=1;
//psiTurk.recordTrialData({'phase':'SA_wh', 'status':'SA_correct'+SA_correct});
psiTurk.recordTrialData({'phase':'SA_wh',  'status':'SA_Berth1'});
    }); 
    
   $("#SA_Berth2").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    // $("#SA_Berth3").hide();
    
    SA_incorrect +=1;
//psiTurk.recordTrialData({'phase':'SA_wh', 'status':'SA_incorrect'+SA_incorrect});
psiTurk.recordTrialData({'phase':'SA_wh',  'status':'SA_Berth2'});
    });
    
   
   /* $("#SA_Berth3").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    $("#SA_Berth3").hide();
    
    SA_incorrect +=1;
//psiTurk.recordTrialData({'phase':'SA_wh',  'status':'SA_Berth3'});
psiTurk.recordTrialData({'phase':'SA_wh',  'status':'SA_Berth3'});
    });    */ 
    
    }
    
    
     
    if (saBlockedBerth == 1)
    {
    psiTurk.recordTrialData({'phase':'SA_wh_block',  'status':'Berth2 is blocked'});
    setSituationAwarenessScreenActive(true);
    $("#SA_Berth1").show();
    $("#SA_Berth2").show();
    // $("#SA_Berth3").show();
    $("#SA").html(SA_question);
    
    $("#SA_Berth1").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    // $("#SA_Berth3").hide();
    
    SA_incorrect +=1;
//psiTurk.recordTrialData({'phase':'SA_wh', 'status':'SA_incorrect'+SA_incorrect});
psiTurk.recordTrialData({'phase':'SA_wh',  'status':'SA_Berth1'});
    }); 
    
   $("#SA_Berth2").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    // $("#SA_Berth3").hide();
    
    SA_correct +=1;
//psiTurk.recordTrialData({'phase':'SA_wh', 'status':'SA_correct'+SA_correct});
psiTurk.recordTrialData({'phase':'SA_wh',  'status':'SA_Berth2'});
    });
    
   
 /*   $("#SA_Berth3").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    $("#SA_Berth3").hide();
    
    SA_incorrect +=1;
//psiTurk.recordTrialData({'phase':'SA_wh',  'status':'SA_incorrect'+SA_incorrect});
psiTurk.recordTrialData({'phase':'SA_wh',  'status':'SA_Berth3'});

    }); */
    
    
    
    }
     
 /*    if (saBlockedBerth == 2)
    {
    psiTurk.recordTrialData({'phase':'SA_wh_block',  'status':'Berth3 is blocked.'});
    setSituationAwarenessScreenActive(true);
    $("#SA_Berth1").show();
    $("#SA_Berth2").show();
    $("#SA_Berth3").show();
    $("#SA").html(SA_question);
    
    $("#SA_Berth1").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    $("#SA_Berth3").hide();
    
    SA_incorrect +=1;
//psiTurk.recordTrialData({'phase':'SA_wh', 'status':'SA_incorrect'+SA_incorrect});
psiTurk.recordTrialData({'phase':'SA_wh',  'status':'SA_Berth1'});
    }); 
    
   $("#SA_Berth2").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    $("#SA_Berth3").hide();
    
    SA_incorrect +=1;
//psiTurk.recordTrialData({'phase':'SA_wh', 'status':'SA_incorrect'+SA_incorrect});
psiTurk.recordTrialData({'phase':'SA_wh',  'status':'SA_Berth2'});

    });
    
   
    $("#SA_Berth3").click(function() {
    
    $("#id_SA").hide();
    $("#SA_Berth1").hide();
    $("#SA_Berth2").hide();
    $("#SA_Berth3").hide();
    
    SA_correct +=1;
//psiTurk.recordTrialData({'phase':'SA_wh',  'status':'SA_correct'+SA_correct});
psiTurk.recordTrialData({'phase':'SA_wh',  'status':'SA_Berth3'});
    });
    
    }*/
      }, 45000);
  } 
  
if (condition == 0 || condition == 3 || condition == 6 ) {



var n_zero_number= 0;
var n_zero_rand_no_zero = 0;
var n_zero_text1 = ["Now please press the above number"];
var n_zero_get_code = 0;
var n_zero_get_text= 0;
var n_zero_correct = 0;
var n_zero_incorrect =0;
var n_zero_arraykeycode = new Array;
var n_zero_arraygetcode = new Array;
var n_zero_newkeycode =0;
var n_zero_newgetcode = 0;
var n_zero_incorrectkeycode = 0;


$(document)
    .off("keypress.nback")
    .on("keypress.nback", function(event) {

        $("#anykey").hide();

        var keycode = event.which || event.keyCode;

        console.count("N_ZERO_KEYPRESS_HANDLER_EXECUTED");
        console.log("N_ZERO key:", keycode, "time:", Date.now());

        // Get the currently displayed number
        n_zero_number = "\"" + n_zero_rand_no_zero + "\"";
        n_zero_get_code = n_zero_number.charCodeAt(1);

        // Store the keypress and displayed number
        n_zero_arraykeycode.push(keycode);
        n_zero_arraygetcode.push(n_zero_get_code);

        // Get the most recent keypress and current stimulus
        n_zero_newkeycode =
            n_zero_arraykeycode[n_zero_arraykeycode.length - 1];

        n_zero_newgetcode =
            n_zero_arraygetcode[n_zero_arraygetcode.length - 1];

        console.log("newkeycode: " + n_zero_newkeycode);
        console.log("newgetcode: " + n_zero_newgetcode);

        // Compare the keypress against the current stimulus
        if (n_zero_newgetcode == n_zero_newkeycode) {

            psiTurk.recordTrialData({
                'phase': 'N_zero',
                'status': 'correct'
            });

            console.log("n_zero_correct");

            $("#n_zero_correct").html("You pressed " + String.fromCharCode(n_zero_newkeycode));
            $("#n_zero_correct").css("color", "green");
            $("#n_zero_correct").show();
            $("#n_zero_incorrect").hide();

        } else {

            psiTurk.recordTrialData({
                'phase': 'N_zero',
                'status': 'incorrect'
            });

            console.log("n_zero_incorrect");

            $("#n_zero_incorrect").html("You pressed " + String.fromCharCode(n_zero_newkeycode));
            $("#n_zero_incorrect").css("color", "red");
            $("#n_zero_incorrect").show();
            $("#n_zero_correct").hide();
        }

        // Generate the next stimulus
        n_zero_rand_no_zero = Math.floor(Math.random() * 10);

        var hexArray = [
            'lightblue', 'coral', 'green', 'yellow', 'blue',
            'red', 'lightgreen', 'violet', 'black', 'grey',
            'yellowgreen', 'turquoise', 'slateblue', 'saddlebrown',
            'orange', 'olive', 'maroon', 'hotpink', 'lime',
            'teal', 'indigo', 'mediumaquamarine', 'aqua'
        ];

        var randomColor =
            hexArray[Math.floor(Math.random() * hexArray.length)];

        $("#n_zero_rand_no_zero").html(n_zero_rand_no_zero);
        $("#n_zero_rand_no_zero").css("color", randomColor);

        $("#n_zero_nback_zero").html(n_zero_text1);

    });
}

if (condition==1 || condition==4 || condition==7)

{


var number_one= 0;
var rand_no_one = 0;
var text1_one = [" Now please press the number shown **1** previously"];
var get_code_one = 0;
var get_text_one= 0;
var correct_one = 0;
var incorrect_one =0;
var arraykeycode_one = new Array;
var arraygetcode_one = new Array;
var newkeycode_one =0;
var newgetcode_one = 0;
var incorrect_onekeycode = 0;

$(document)
    .off("keypress.nback")
    .on("keypress.nback", function(event) {
    $("#anykey").hide();

    var keycode = event.which || event.keyCode;

    rand_no_one = Math.floor(Math.random() * 10);

    var hexArray = ['lightblue','coral','green', 'yellow', 'blue', 'red', 'lightgreen', 'violet', 'black', 'grey', 'yellowgreen', 'turquoise', 'slateblue', 'saddlebrown', 'orange', 'olive','maroon','hotpink','lime', 'teal', 'indigo','mediumaquamarine','aqua']

    var randomColor = hexArray[Math.floor(Math.random() * hexArray.length)];

    number_one =  "\""+rand_no_one+"\""
    
    get_code_one = number_one.charCodeAt(1) 

   // console.log(get_code);
   // console.log(keycode);
    arraykeycode_one.push(keycode)
    arraygetcode_one.push(get_code_one);
    
     for (var i =0; i<1;i++)
     {
    $("#rand_no_one").html(rand_no_one);
    $("#rand_no_one").css("color",randomColor);
  
 
    $("#presenter_one").html("Please press enter to see the next number in the sequence");
     }
    
    
	  
   for (var i =1; i<arraykeycode_one.length;i++)
     {
     newkeycode_one = arraykeycode_one[i];
    // console.log("array"+arraykeycode_one[i])
     }
     
     for (var j =0; j<arraygetcode_one.length;j++)
     {
     newgetcode_one = arraygetcode_one[j-2];
    // console.log("array"+arraygetcode_one[i])
     }
     
     
    for (var i = 1; i<arraykeycode_one.length;i++) {
    $("#rand_no_one").html(rand_no_one);
    $("#rand_no_one").css("color",randomColor);

     $("#nback_one").html(text1_one);
      $("#presenter_one").hide()}
     
     
     console.log("newkeycode_one"+newkeycode_one);
     console.log("newgetcode_one"+newgetcode_one);
     
     // N-one warm-up: do not score the first two inputs
        if (arraygetcode_one.length < 3) {

            $("#correct_one").hide();
            $("#incorrect_one").hide();

            console.log("N_one warm-up: " + arraygetcode_one.length + "/2");

        } else {

            incorrect_onekeycode = newkeycode_one;

            if (newgetcode_one == newkeycode_one) {

                psiTurk.recordTrialData({
                    'phase': 'N_one',
                    'status': 'correct'
                });

                console.log("correct_one");

                $("#correct_one").html("You pressed " + String.fromCharCode(newkeycode_one));
                $("#correct_one").css("color", "green");
                $("#correct_one").show();
                $("#incorrect_one").hide();

            } else {

                psiTurk.recordTrialData({
                    'phase': 'N_one',
                    'status': 'incorrect'
                });

                console.log("incorrect_one");

                $("#incorrect_one").html("You pressed " + String.fromCharCode(newkeycode_one));
                $("#incorrect_one").css("color", "red");
                $("#incorrect_one").show();
                $("#correct_one").hide();
            }
        }
  });




}




if (condition==2 || condition==5 || condition==8)

{ 
var number_two= 0;
var rand_no_two = 0;
var text1_two = [" Now please press the number shown **2** previously"];
var get_code_two = 0;
var get_text_two= 0;
var correct_two = 0;
var incorrect_two =0;
var arraykeycode_two = new Array;
var arraygetcode_two = new Array;
var newkeycode_two =0;
var newgetcode_two = 0;
var incorrect_twokeycode = 0;


$(document)
    .off("keypress.nback")
    .on("keypress.nback", function(event) {

    $("#anykey").hide();

    var keycode = event.which || event.keyCode;

    rand_no_two = Math.floor(Math.random() * 10);

   var hexArray = ['lightblue','coral','green', 'yellow', 'blue', 'red', 'lightgreen', 'violet', 'black', 'grey', 'yellowgreen', 'turquoise', 'slateblue', 'saddlebrown', 'orange', 'olive','maroon','hotpink','lime', 'teal', 'indigo','mediumaquamarine','aqua']

   var randomColor = hexArray[Math.floor(Math.random() * hexArray.length)];

          
         
    number_two =  "\""+rand_no_two+"\""
    
    get_code_two = number_two.charCodeAt(1) 

   // console.log(get_code);
   // console.log(keycode);
    arraykeycode_two.push(keycode)
    arraygetcode_two.push(get_code_two);
    
     for (var i =0; i<2;i++)
     {
    $("#rand_no_two").html(rand_no_two);
    $("#rand_no_two").css("color",randomColor);
     
    $("#presenter_two").html("Please press enter to see the next number in the sequence");
     }
    
    
	  
   for (var i =1; i<arraykeycode_two.length;i++)
     {
     newkeycode_two = arraykeycode_two[i];
    // console.log("array"+arraykeycode_two[i])
     }
     
     for (var j =0; j<arraygetcode_two.length;j++)
     {
     newgetcode_two = arraygetcode_two[j-3];
    // console.log("array"+arraygetcode_two[i])
     }
     
     
    for (var i = 2; i<arraykeycode_two.length;i++) {
    $("#rand_no_two").html(rand_no_two);
    $("#rand_no_two").css("color",randomColor);
       
     $("#nback_two").html(text1_two);
      $("#presenter_two").hide()}
     
     
     // Only begin scoring after the first three warm-up inputs.
    if (arraygetcode_two.length >= 4) {

        console.log("newkeycode_two"+newkeycode_two);
        console.log("newgetcode_two"+newgetcode_two);

        incorrect_twokeycode = newkeycode_two;

        if (newgetcode_two == newkeycode_two) {

            psiTurk.recordTrialData({
                'phase': 'N_two',
                'status': 'correct'
            });

            console.log("correct_two");

            $("#correct_two").html("You pressed " + String.fromCharCode(newkeycode_two));
            $("#correct_two").css("color", "green");
            $("#correct_two").show();
            $("#incorrect_two").hide();

        } else {

            psiTurk.recordTrialData({
                'phase': 'N_two',
                'status': 'incorrect'
            });

            console.log("incorrect_two");

            $("#incorrect_two").html("You pressed " + String.fromCharCode(newkeycode_two));
            $("#correct_two").css("color", "red");
            $("#incorrect_two").show();
            $("#correct_two").hide();
        }

    } else {

        // Warm-up: do not record a correct or incorrect response.
        $("#correct_two").hide();
        $("#incorrect_two").hide();

        console.log("N_two warm-up: " + arraygetcode_two.length + "/3");
    }
  });


 }



//--- conditions ---------------------------------------------------------

if (condition==0)


{

myFunction();
sawareness();
startExperimentInterval(myFunction, 80000);
clearTimeout(silentclear); 
clearTimeout(whclear);
startExperimentInterval(sawareness, 100000);

}


if (condition==1)


{

myFunction();
sawareness();
startExperimentInterval(myFunction, 80000);
clearTimeout(silentclear); 
clearTimeout(whclear);
startExperimentInterval(sawareness, 100000);
}

if (condition==2)


{

myFunction();
sawareness();
startExperimentInterval(myFunction, 80000);
clearTimeout(whclear);
clearTimeout(silentclear); 
startExperimentInterval(sawareness, 100000);

}


if (condition==3)


{

whFunction();
sawareness_wh();
clearTimeout(myfunctionclear); 
startExperimentInterval(whFunction, 80000);
clearTimeout(silentclear); 
startExperimentInterval(sawareness_wh, 100000);


}


if (condition==4)


{

whFunction();
sawareness_wh();
clearTimeout(myfunctionclear); 
startExperimentInterval(whFunction, 80000);
clearTimeout(silentclear); 
startExperimentInterval(sawareness_wh, 100000);

}

if (condition==5)


{

whFunction();
sawareness_wh();
startExperimentInterval(whFunction, 80000);
clearTimeout(silentclear); 
clearTimeout(myfunctionclear); 
startExperimentInterval(sawareness_wh, 100000);
}


if (condition==6)


{

silentFunction();
sawareness_silent();
startExperimentInterval(silentFunction, 80000);
clearTimeout(myfunctionclear); 
clearTimeout(whclear);
startExperimentInterval(sawareness_silent, 100000);
}

if (condition==7)


{

silentFunction();
sawareness_silent();
startExperimentInterval(silentFunction, 80000);
clearTimeout(myfunctionclear); 
clearTimeout(whclear);
startExperimentInterval(sawareness_silent, 100000);
}


if (condition==8)


{

silentFunction();
sawareness_silent();
startExperimentInterval(silentFunction, 80000);
clearTimeout(myfunctionclear); 
clearTimeout(whclear);
startExperimentInterval(sawareness_silent, 100000);
}


var timeleft = 480;


  var downloadTimer = setInterval(function(){
  if(timeleft <= 0){
    clearInterval(downloadTimer);
   $("#countdown").html("Game Over");
   currentview = new Questionnaire();


  } else {
  
    minutes = parseInt(timeleft/60, 10);
    seconds = parseInt(timeleft % 60, 10);
    
    minutes = minutes < 10 ? "0" + minutes : minutes;
    seconds = seconds < 10 ? "0" + seconds : seconds;
    
   $("#countdown").html("Time Left: " + minutes + ":" + seconds);
    

  }
  timeleft -= 1;
}, 1000);

    
    
record_responses();


}


var Questionnaire = function() {
    // Disable N-back keyboard input before the check question
    stopExperimentTimers();

    psiTurk.finishInstructions();
    
    var error_message = "<h1>Oops!</h1><p>Something went wrong submitting your information. This might happen if you lose your internet connection. Press the button to resubmit.</p><button id='resubmit'>Resubmit</button>";

    record_responses = function() {

	psiTurk.recordTrialData({'phase':'checkquestion', 'status':'submit'});

	var radio_groups = {}
	$(":radio").each(function(i, val){
	    radio_groups[this.name] = true;
	})

	    for(group in radio_groups){
	        //psiTurk.recordUnstructuredData(group,$(":radio[name='"+group+"']:checked").val());
		psiTurk.recordUnstructuredData("final_check_question",$(":radio[name='"+group+"']:checked").val());
		
	    }

    };

    prompt_resubmit = function() {
	replaceBody(error_message);
	$("#resubmit").click(resubmit);
    };

    resubmit = function() {
	replaceBody("<h1>Trying to resubmit...</h1>");
	reprompt = setTimeout(prompt_resubmit, 10000);

	psiTurk.saveData({
	    success: function() {
		clearInterval(reprompt);

	    },
	    error: prompt_resubmit
	});
    };

    
    // Load the questionnaire snippet 
    psiTurk.showPage('check_question.html');

    psiTurk.recordTrialData({'phase':'checkquestion', 'status':'begin'});
    
 $("input[name=check]").change(function(){
	$('#next').removeAttr('disabled');
    });
    
    

	
$("#next").click(function () {
    	record_responses(); 
    	psiTurk.saveData();   
       currentview = new FinalQuestion();
	 
    });	
	
	
};



var FinalQuestion = function() {

	psiTurk.finishInstructions();

    var error_message = "<h1>Oops!</h1><p>Something went wrong submitting your information. This might happen if you lose your internet connection. Press the button to resubmit.</p><button id='resubmit'>Resubmit</button>";

    record_responses = function() {

      psiTurk.recordTrialData({'phase':'finalquestion', 'status':'submit'});

      psiTurk.recordUnstructuredData('Open_Response_Robot', document.getElementById("openresponse1").value);


    };

       prompt_resubmit = function() {
	replaceBody(error_message);
	$("#resubmit").click(resubmit);
    };

    resubmit = function() {
	replaceBody("<h1>Trying to resubmit...</h1>");
	reprompt = setTimeout(prompt_resubmit, 10000);

	psiTurk.saveData({
	    success: function() {
		clearInterval(reprompt);

	    },
	    error: prompt_resubmit
	});
    };


    psiTurk.showPage('postquestionaire.html');
    window.scrollTo(0, 0);
    psiTurk.recordTrialData({'phase':'finalquestion', 'status':'begin'});

  var r1, r2 = false;

  function checkenable(){
      if (r1 && r2){
          $('#next').removeAttr('disabled');
      }
      else {
          $('#next').prop('disabled', true);
      }
  }

  

    $("#next").click(function () {
      if (!$.trim($("#openresponse1").val())) {
        alert("Complete the question before moving on.")
      } else {
      	record_responses();
        psiTurk.saveData({
                  success: function(){
                      psiTurk.computeBonus('compute_bonus', function() {
                          psiTurk.completeHIT(); 
                      });
                  },
                  error: prompt_resubmit});
      }
    });

	
	
	
	
};









var currentview;


$(window).on('load', async () => {
    await init;
    psiTurk.doInstructions(
    	instructionPages, 
    	function() { currentview = new Nback(); } 
    );
});
